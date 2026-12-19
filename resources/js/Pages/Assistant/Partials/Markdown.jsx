import { cn } from '@/lib/utils';
import { Fragment, memo } from 'react';

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|(?<![\w*])\*[^*\s][^*\n]*\*(?![\w*]))/g;
const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;
const HEADING = /^#{1,6}\s+/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/**
 * The address of a page of this app, or null for anywhere else: an answer
 * is written by an AI from records others typed, so it may never send the
 * user to another site.
 */
function ownPage(address) {
    try {
        const url = new URL(address, window.location.origin);

        return url.origin === window.location.origin && /^https?:$/.test(url.protocol) ? url.pathname + url.search + url.hash : null;
    } catch {
        return null;
    }
}

function Inline({ text }) {
    return text.split(INLINE).map((part, index) => {
        if (index % 2 === 0) {
            return <Fragment key={index}>{part}</Fragment>;
        }

        if (part.startsWith('**')) {
            return (
                <strong key={index} className="font-semibold text-foreground">
                    <Inline text={part.slice(2, -2)} />
                </strong>
            );
        }

        if (part.startsWith('`')) {
            return (
                <code key={index} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.8125rem]">
                    {part.slice(1, -1)}
                </code>
            );
        }

        if (part.startsWith('*')) {
            return <em key={index}>{part.slice(1, -1)}</em>;
        }

        const [, label, address] = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        const page = ownPage(address);

        // Scout has a tab of its own, so what it links to opens in another and the chat stays.
        return page ? (
            <a key={index} href={page} target="_blank" rel="noopener" className="font-medium text-brand-ink underline decoration-brand-cyan/40 underline-offset-4 hover:decoration-brand-cyan">
                {label}
            </a>
        ) : (
            <Fragment key={index}>{label}</Fragment>
        );
    });
}

const cellsOf = (line) =>
    line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim());

/** Figures line up at the end of their column. */
const isFigure = (cell) => /^[*\s]*(?:[A-Z]{3}\s*)?[-+]?[\d,.٠-٩]+\s*[%MK]?[*\s]*$/.test(cell);

function Table({ rows: [head, ...rows] }) {
    const atEnd = head.map((_, column) => rows.length > 0 && rows.every((row) => !row[column] || isFigure(row[column])));

    return (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-(--card-shadow)">
            <div className="overflow-x-auto">
                <table className="w-full text-[0.875rem]">
                    <thead className="bg-[color-mix(in_oklab,var(--color-brand-cyan)_6%,var(--card))]">
                        <tr>
                            {head.map((cell, column) => (
                                <th key={column} scope="col" className={cn('px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap text-muted-foreground', atEnd[column] ? 'text-end' : 'text-start')}>
                                    <Inline text={cell} />
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {rows.map((row, index) => (
                            <tr key={index} className="transition-colors hover:bg-muted/40">
                                {head.map((_, column) => (
                                    <td
                                        key={column}
                                        className={cn('min-w-24 px-3.5 py-3', atEnd[column] ? 'text-end whitespace-nowrap tabular-nums' : 'text-start', column === 0 && 'font-medium')}
                                    >
                                        <bdi>
                                            <Inline text={row[column] ?? ''} />
                                        </bdi>
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/** The text in blocks: headings, lists, tables and paragraphs. */
function blocksOf(text) {
    const lines = text.replace(/\r/g, '').split('\n');
    const blocks = [];
    let index = 0;

    const startsBlock = (at) => HEADING.test(lines[at]) || BULLET.test(lines[at]) || NUMBERED.test(lines[at]) || (lines[at].includes('|') && TABLE_RULE.test(lines[at + 1] ?? ''));

    while (index < lines.length) {
        const line = lines[index];

        if (line.trim() === '' || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
            index += 1;
        } else if (line.includes('|') && TABLE_RULE.test(lines[index + 1] ?? '')) {
            const rows = [cellsOf(line)];

            for (index += 2; index < lines.length && lines[index].includes('|'); index += 1) {
                rows.push(cellsOf(lines[index]));
            }

            blocks.push({ type: 'table', rows });
        } else if (HEADING.test(line)) {
            blocks.push({ type: 'heading', text: line.replace(HEADING, '') });
            index += 1;
        } else if (BULLET.test(line) || NUMBERED.test(line)) {
            const marker = BULLET.test(line) ? BULLET : NUMBERED;
            const start = Number.parseInt(line, 10) || 1;
            const items = [];

            for (; index < lines.length && lines[index].trim() !== ''; index += 1) {
                if (marker.test(lines[index])) {
                    items.push(lines[index].replace(marker, ''));
                } else if (/^\s{2,}/.test(lines[index])) {
                    items[items.length - 1] += `\n${lines[index].trim().replace(BULLET, '– ')}`;
                } else {
                    break;
                }
            }

            blocks.push({ type: 'list', isNumbered: marker === NUMBERED, start, items });
        } else {
            const paragraph = [line];

            for (index += 1; index < lines.length && lines[index].trim() !== '' && !startsBlock(index); index += 1) {
                paragraph.push(lines[index]);
            }

            blocks.push({ type: 'text', text: paragraph.join('\n') });
        }
    }

    return blocks;
}

/**
 * An answer as Scout writes it, in Markdown: bold, links to the app's own
 * pages, lists and tables. Nothing in it is ever put in the page as HTML.
 */
export default memo(function Markdown({ text }) {
    return blocksOf(text).map((block, index) => {
        switch (block.type) {
            case 'table':
                return <Table key={index} rows={block.rows} />;
            case 'heading':
                return (
                    <h3 key={index} dir="auto" className="font-heading text-base font-semibold">
                        <Inline text={block.text} />
                    </h3>
                );
            case 'list': {
                const List = block.isNumbered ? 'ol' : 'ul';

                return (
                    <List key={index} dir="auto" className="flex flex-col gap-2 ps-1 text-[0.9375rem] leading-7 text-foreground/90">
                        {block.items.map((item, position) => (
                            <li key={position} className="flex gap-3">
                                {block.isNumbered ? (
                                    <span className="min-w-5 shrink-0 font-semibold text-brand-ink tabular-nums">{block.start + position}.</span>
                                ) : (
                                    <span aria-hidden="true" className="mt-[0.7rem] size-1.5 shrink-0 rounded-full bg-brand-cyan" />
                                )}
                                <span className="min-w-0 text-pretty whitespace-pre-line">
                                    <Inline text={item} />
                                </span>
                            </li>
                        ))}
                    </List>
                );
            }
            default:
                return (
                    <p key={index} dir="auto" className="text-[0.9375rem] leading-7 text-pretty whitespace-pre-line text-foreground/90">
                        <Inline text={block.text} />
                    </p>
                );
        }
    });
});

/** The plain words of an answer, for copying. */
export const plainText = (text) =>
    text
        .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '$1')
        .replaceAll('**', '')
        .replace(/^#{1,6}\s+/gm, '');
