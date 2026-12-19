<?php

namespace Database\Seeders;

use App\Models\Quotation;
use Illuminate\Database\Seeder;

/**
 * Two types of quotation for the demo company, each with a short template:
 * a room quotation for companies and a lease offer for landlords, and one
 * draft written from the first for a client company on file.
 *
 * Safe to re-run: types are matched on their name within the company, and
 * the draft is only written while the company has no quotation.
 * Requires CompanySeeder; uses the first client company when ClientSeeder has run.
 */
class QuotationSeeder extends Seeder
{
    public const ROOM_QUOTATION = 'Room quotation';

    public const LEASE_OFFER = 'Lease offer';

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $company = CompanySeeder::demoCompany();

        $roomQuotation = $company->quotationTypes()->updateOrCreate(['name' => self::ROOM_QUOTATION], [
            'description' => 'Rooms offered to a company for its staff.',
            'template_html' => $this->template('QUOTATION', $company->name, <<<'HTML'
                <p>Prepared for <strong>{{client_name}}</strong><br>{{client_phone}} · {{client_email}}</p>
                <p>Thank you for your interest. We are pleased to offer you the following.</p>
                <table>
                    <tr><th>Description</th><th class="number">Rooms</th><th class="number">Rent a month (AED)</th></tr>
                    <tr><td>Dormitory room, sleeps 8</td><td class="number">{{rooms}}</td><td class="number">{{monthly_rent}}</td></tr>
                </table>
                <p>Prices are valid for 14 days. Payment by cheque or bank transfer.</p>
                HTML),
        ]);

        $company->quotationTypes()->updateOrCreate(['name' => self::LEASE_OFFER], [
            'description' => 'An offer to a landlord to lease their building.',
            'template_html' => $this->template('LEASE OFFER', $company->name, <<<'HTML'
                <p>To <strong>{{landlord_name}}</strong></p>
                <p>We would like to lease <strong>{{building}}</strong> for {{years}} years at an annual rent of AED {{annual_rent}}, paid by four cheques a year.</p>
                <p>We take on the building's maintenance for the whole lease.</p>
                HTML),
        ]);

        if ($company->quotations()->exists()) {
            return;
        }

        $client = $company->clients()->where('client_type', 'company')->orderBy('id')->first();
        $draft = $company->quotations()->make([
            'name' => 'Rooms for 40 staff',
            'recipient_kind' => 'company',
            'client_id' => $client?->id,
            'recipient_name' => $client?->name ?? 'Bluewave Logistics',
            'recipient_phone' => $client?->phone,
            'recipient_email' => $client?->email,
            'content_html' => $roomQuotation->template_html,
        ]);
        $draft->forceFill([
            'quotation_type_id' => $roomQuotation->id,
            'quotation_number' => Quotation::nextNumber($company->id),
        ])->save();
    }

    /**
     * A whole page for a template: the company's name, the title with the
     * quotation's number and date, then `$body`.
     */
    private function template(string $title, string $companyName, string $body): string
    {
        $companyName = e($companyName);

        return <<<HTML
            <!DOCTYPE html>
            <html lang="en">
            <head>
            <meta charset="utf-8">
            <title>{$title}</title>
            <style>
                body { font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937; margin: 0; padding: 56px; }
                header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #1e40af; padding-bottom: 16px; margin-bottom: 24px; }
                h1 { margin: 0; font-size: 28px; letter-spacing: 2px; color: #1e40af; }
                .company { font-size: 20px; font-weight: 700; color: #0b1a5c; }
                table { width: 100%; border-collapse: collapse; margin: 16px 0; }
                th { background: #1e40af; color: #ffffff; text-align: left; padding: 10px 12px; }
                td { padding: 10px 12px; border-bottom: 1px solid #e5e7eb; }
                .number { text-align: right; }
                footer { margin-top: 48px; font-size: 13px; }
            </style>
            </head>
            <body>
            <header>
                <div class="company">{$companyName}</div>
                <div><h1>{$title}</h1>{{quotation_number}} · {{date}}</div>
            </header>
            {$body}
            <footer>Prepared by <strong>{{prepared_by}}</strong></footer>
            </body>
            </html>
            HTML;
    }
}
