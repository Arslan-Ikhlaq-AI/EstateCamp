<?php

namespace App\Http\Controllers\Concerns;

use RuntimeException;
use ZipArchive;

/**
 * Makes Excel workbooks on the server, without a library: an .xlsx file is
 * a zip of a few XML files. They look like those the reports make in the
 * browser (resources/js/lib/xlsx.js). Amounts and dates are real numbers and
 * dates, so Excel can add up, sort and filter them.
 *
 * A sheet is `name`, `title`, `notes` (lines under the title), `columns`
 * (each a `header` and a `type`: text, date, count, amount, or total for an
 * amount added up at the bottom) and `rows`, lists of values in the
 * columns' order. A row with one value heads the rows under it.
 *
 * @phpstan-type Sheet array{name: string, title: string, notes: list<string>, columns: list<array{header: string, type: string}>, rows: list<list<string|int|float|null>>}
 */
trait WritesWorkbooks
{
    private const XML_START = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'."\n";

    private const SHEET_XMLNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

    private const RELATIONS_XMLNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

    private const PACKAGE_XMLNS = 'http://schemas.openxmlformats.org/package/2006';

    private const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

    /**
     * The cell looks, by their place in the cellXfs of workbookStyles().
     */
    private const CELL_STYLES = ['text' => 0, 'title' => 1, 'header' => 2, 'date' => 3, 'amount' => 4, 'total' => 4, 'count' => 5, 'bold' => 6, 'boldAmount' => 7, 'note' => 8];

    private const COLUMN_WIDTHS = ['date' => 14, 'amount' => 16, 'total' => 16, 'count' => 12];

    /**
     * The narrowest and widest a column of text gets.
     */
    private const TEXT_WIDTHS = [12, 48];

    /**
     * Save `$sheets` as a workbook at `$path`.
     *
     * @param  list<Sheet>  $sheets
     */
    protected function writeWorkbook(string $path, array $sheets, string $totalLabel, bool $isRtl = false): void
    {
        $workbook = new ZipArchive;

        if ($workbook->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException("The workbook {$path} could not be made.");
        }

        $numbers = range(1, count($sheets));
        $overrides = implode('', array_map(fn (int $number) => '<Override PartName="/xl/worksheets/sheet'.$number.'.xml" ContentType="'.self::SHEET_TYPE.'.worksheet+xml"/>', $numbers));
        $names = implode('', array_map(fn (int $number) => '<sheet name="'.$this->sheetName($sheets[$number - 1]['name']).'" sheetId="'.$number.'" r:id="rId'.$number.'"/>', $numbers));
        $relations = implode('', array_map(fn (int $number) => '<Relationship Id="rId'.$number.'" Type="'.self::RELATIONS_XMLNS.'/worksheet" Target="worksheets/sheet'.$number.'.xml"/>', $numbers));

        $workbook->addFromString('[Content_Types].xml', self::XML_START.'<Types xmlns="'.self::PACKAGE_XMLNS.'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'.self::SHEET_TYPE.'.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="'.self::SHEET_TYPE.'.styles+xml"/>'.$overrides.'</Types>');
        $workbook->addFromString('_rels/.rels', self::XML_START.'<Relationships xmlns="'.self::PACKAGE_XMLNS.'/relationships"><Relationship Id="rId1" Type="'.self::RELATIONS_XMLNS.'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $workbook->addFromString('xl/workbook.xml', self::XML_START.'<workbook xmlns="'.self::SHEET_XMLNS.'" xmlns:r="'.self::RELATIONS_XMLNS.'"><sheets>'.$names.'</sheets></workbook>');
        $workbook->addFromString('xl/_rels/workbook.xml.rels', self::XML_START.'<Relationships xmlns="'.self::PACKAGE_XMLNS.'/relationships">'.$relations.'<Relationship Id="rId'.(count($sheets) + 1).'" Type="'.self::RELATIONS_XMLNS.'/styles" Target="styles.xml"/></Relationships>');
        $workbook->addFromString('xl/styles.xml', $this->workbookStyles());

        foreach ($sheets as $index => $sheet) {
            $workbook->addFromString('xl/worksheets/sheet'.($index + 1).'.xml', $this->sheetXml($sheet, $totalLabel, $isRtl));
        }

        if (! $workbook->close()) {
            throw new RuntimeException("The workbook {$path} could not be saved.");
        }
    }

    /**
     * One sheet: its title and notes, then the table with its header kept in
     * view, a filter on every column and a row of totals.
     *
     * @param  Sheet  $sheet
     */
    private function sheetXml(array $sheet, string $totalLabel, bool $isRtl): string
    {
        ['columns' => $columns, 'rows' => $rows] = $sheet;
        $types = array_column($columns, 'type');
        $row = 0;
        $lines = '';
        $add = function (array $cells) use (&$row, &$lines): void {
            $row++;
            $xml = '';

            foreach (array_values($cells) as $column => [$value, $style]) {
                $xml .= $this->cellXml($this->columnName($column).$row, $value, self::CELL_STYLES[$style]);
            }

            $lines .= "<row r=\"{$row}\">{$xml}</row>";
        };

        $add([[$sheet['title'], 'title']]);

        foreach ($sheet['notes'] as $note) {
            $add([[$note, 'note']]);
        }

        $row++;
        $add(array_map(fn (array $column) => [$column['header'], 'header'], $columns));
        $headerRow = $row;

        foreach ($rows as $values) {
            $add(count($values) === 1 && count($columns) > 1
                ? array_map(fn (int $index) => [$values[$index] ?? null, 'bold'], array_keys($columns))
                : array_map(fn (string|int|float|null $value, string $type) => [$type === 'date' && $value !== null ? $this->dayNumber($value) : $value, $type === 'count' && is_float($value) ? 'text' : $type], $values, $types));
        }

        $lastRow = $row;

        if ($rows !== [] && in_array('total', $types, true)) {
            $add(array_map(fn (string $type, int $index) => match (true) {
                $type === 'total' => [round(array_sum(array_column($rows, $index)), 2), 'boldAmount'],
                $index === 0 => [$totalLabel, 'bold'],
                default => [null, 'bold'],
            }, $types, array_keys($types)));
        }

        $widths = implode('', array_map(fn (string $type, int $index) => '<col min="'.($index + 1).'" max="'.($index + 1).'" width="'.(self::COLUMN_WIDTHS[$type] ?? $this->textWidth($columns[$index]['header'], array_column($rows, $index))).'" customWidth="1"/>', $types, array_keys($types)));

        return self::XML_START.'<worksheet xmlns="'.self::SHEET_XMLNS.'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
            .'<sheetViews><sheetView workbookViewId="0"'.($isRtl ? ' rightToLeft="1"' : '').'><pane ySplit="'.$headerRow.'" topLeftCell="A'.($headerRow + 1).'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            ."<cols>{$widths}</cols><sheetData>{$lines}</sheetData>"
            .'<autoFilter ref="A'.$headerRow.':'.$this->columnName(count($columns) - 1).$lastRow.'"/>'
            .'<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
    }

    /**
     * How wide a column of text has to be for its longest value.
     *
     * @param  list<string|int|float|null>  $values
     */
    private function textWidth(string $header, array $values): int
    {
        $longest = max(array_map(fn (string|int|float|null $value) => mb_strlen((string) $value), [$header, ...$values]));

        return max(self::TEXT_WIDTHS[0], min(self::TEXT_WIDTHS[1], $longest + 3));
    }

    private function cellXml(string $at, string|int|float|null $value, int $style): string
    {
        return match (true) {
            $value === null, $value === '' => "<c r=\"{$at}\" s=\"{$style}\"/>",
            is_string($value) => "<c r=\"{$at}\" s=\"{$style}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">{$this->escapeXml($value)}</t></is></c>",
            default => "<c r=\"{$at}\" s=\"{$style}\"><v>{$value}</v></c>",
        };
    }

    /**
     * Text safe inside XML, without the characters it has no place for,
     * which would stop Excel opening the file.
     */
    private function escapeXml(string $text): string
    {
        return preg_replace('/[^\x{9}\x{A}\x{D}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', htmlspecialchars($text, ENT_QUOTES | ENT_XML1 | ENT_SUBSTITUTE, 'UTF-8'));
    }

    /**
     * 0 is A, 25 is Z and 26 is AA.
     */
    private function columnName(int $index): string
    {
        $name = '';

        for ($left = $index + 1; $left > 0; $left = intdiv($left - 1, 26)) {
            $name = chr(65 + ($left - 1) % 26).$name;
        }

        return $name;
    }

    /**
     * A day (YYYY-MM-DD) as Excel counts them, from the end of 1899.
     */
    private function dayNumber(string $day): int
    {
        return intdiv((int) strtotime(substr($day, 0, 10).' UTC'), 86400) + 25569;
    }

    /**
     * A name Excel takes for a sheet: 31 characters, without the ones it forbids.
     */
    private function sheetName(string $name): string
    {
        return $this->escapeXml(mb_substr(preg_replace('/[\[\]:*?\/\\\\]/u', ' ', $name), 0, 31));
    }

    private function workbookStyles(): string
    {
        return self::XML_START.'<styleSheet xmlns="'.self::SHEET_XMLNS.'">'
            .'<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\ mmm\ yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>'
            .'<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><color rgb="FF0B1A5C"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/></font></fonts>'
            .'<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D3FBB"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF0FE"/></patternFill></fill></fills>'
            .'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            .'<cellXfs count="9">'
            .'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            .'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
            .'<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
            .'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>'
            .'<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            .'<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            .'<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
            .'<xf numFmtId="165" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>'
            .'<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
            .'</cellXfs></styleSheet>';
    }
}
