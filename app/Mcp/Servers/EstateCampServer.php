<?php

namespace App\Mcp\Servers;

use App\Mcp\Tools\ChequesList;
use App\Mcp\Tools\CompanyTool;
use App\Mcp\Tools\ContractPrepare;
use App\Mcp\Tools\ContractsSearch;
use App\Mcp\Tools\FreeUnits;
use App\Mcp\Tools\GuideSearch;
use App\Mcp\Tools\IncomeReport;
use App\Mcp\Tools\InvoicesList;
use App\Mcp\Tools\MaintenanceSearch;
use App\Mcp\Tools\OccupancyReport;
use App\Mcp\Tools\PaymentsList;
use App\Mcp\Tools\PropertiesSearch;
use App\Mcp\Tools\QuotationPrepare;
use App\Mcp\Tools\QuotationsSearch;
use App\Mcp\Tools\ReceivablesReport;
use App\Models\User;
use Laravel\Mcp\Server;
use Laravel\Mcp\Server\Attributes\Instructions;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Version;

/**
 * The company's MCP server: every tool an AI may use on its records. ECScout
 * uses them inside the app (see EcScout). Another AI app reaches the ones
 * that read at /mcp, with a key made on ECScout's page (see routes/ai.php).
 */
#[Name('EstateCamp')]
#[Version('1.0.0')]
#[Instructions('Read the records of one property company in EstateCamp: its properties, contracts, cheques, invoices, payments, maintenance, quotations and reports, and the guides to using the app. Amounts are in the currency each answer names.')]
class EstateCampServer extends Server
{
    /**
     * @var list<class-string<CompanyTool>>
     */
    public const TOOLS = [
        PropertiesSearch::class,
        FreeUnits::class,
        ContractsSearch::class,
        ChequesList::class,
        InvoicesList::class,
        PaymentsList::class,
        MaintenanceSearch::class,
        QuotationsSearch::class,
        IncomeReport::class,
        OccupancyReport::class,
        ReceivablesReport::class,
        GuideSearch::class,
    ];

    /**
     * Tools that fill in a form for the user to check and save. ECScout's
     * only: what they prepare opens in the app.
     *
     * @var list<class-string<CompanyTool>>
     */
    public const PREPARE_TOOLS = [
        QuotationPrepare::class,
        ContractPrepare::class,
    ];

    protected array $tools = self::TOOLS;

    public int $defaultPaginationLength = 50;

    /**
     * The tools ECScout may use for `$user`, always in the same order.
     *
     * @return list<CompanyTool>
     */
    public static function toolsFor(User $user): array
    {
        return collect([...self::TOOLS, ...self::PREPARE_TOOLS])
            ->map(fn (string $tool) => app($tool))
            ->filter(fn (CompanyTool $tool) => $tool->isFor($user))
            ->values()
            ->all();
    }
}
