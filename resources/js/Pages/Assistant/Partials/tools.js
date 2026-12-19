/**
 * What Scout can do through the company's MCP server, by area, in the order
 * it is shown. The server says which of these the user has. A tool that
 * `prepares` fills in a form the user checks and saves; the rest only read.
 */
const AREAS = [
    { area: 'properties', tools: ['properties_search', 'free_units'] },
    { area: 'contracts', tools: ['contracts_search', 'contract_prepare'] },
    { area: 'money', tools: ['cheques_list', 'invoices_list', 'payments_list'] },
    { area: 'maintenance', tools: ['maintenance_search'] },
    { area: 'quotations', tools: ['quotations_search', 'quotation_prepare'] },
    { area: 'reports', tools: ['income_report', 'occupancy_report', 'receivables_report'] },
    { area: 'guide', tools: ['guide_search'] },
];

export const prepares = (tool) => tool.endsWith('_prepare');

/** The areas with the tools named in `available`, leaving out those with none. */
export const toolsByArea = (available) => AREAS.map(({ area, tools }) => ({ area, tools: tools.filter((tool) => available.includes(tool)) })).filter(({ tools }) => tools.length > 0);
