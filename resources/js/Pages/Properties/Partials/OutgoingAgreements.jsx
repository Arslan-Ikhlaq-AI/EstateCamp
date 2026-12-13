import { useTranslation } from '@/hooks/use-translation';
import IncomingCheques from './IncomingCheques';
import { SectionPart } from './PaymentSection';

/**
 * The cheques the company pays for the property under contract, in two
 * parts: the landlord's head lease (only for super admins) and the
 * contracts with companies, the maintenance contracts (drainage, fire
 * safety, lifts and the rest). Each lists those for the period and those
 * still to pay from before, filtered by where they stand and searched,
 * like the cheques coming in. `idPrefix` keeps the search fields apart
 * where several properties share a page.
 */
export default function OutgoingAgreements({ agreements, currency, statuses, banks, periodLabel, showLandlords, readOnly = false, idPrefix = '' }) {
    const { t } = useTranslation();
    const chequesOf = (kind) =>
        agreements
            .filter((agreement) => agreement.kind === kind)
            .flatMap((agreement) => agreement.cheques)
            .sort((a, b) => (a.chequeDate ?? '').localeCompare(b.chequeDate ?? '') || a.id - b.id);
    const parts = [
        ...(showLandlords ? [{ kind: 'head_lease', key: 'landlords' }] : []),
        { kind: 'maintenance_contract', key: 'companies' },
    ];

    return parts.map(({ kind, key }) => {
        const cheques = chequesOf(kind);

        return (
            <SectionPart key={key} title={t(`propertyPayments.sections.agreements.${key}`)} count={cheques.length} hint={t(`propertyPayments.sections.agreements.${key}Hint`)}>
                <IncomingCheques
                    cheques={cheques}
                    statuses={statuses}
                    banks={banks}
                    currency={currency}
                    direction="issued"
                    readOnly={readOnly}
                    searchId={`${idPrefix}outgoing-${key}-cheques-search`}
                    empty={{
                        title: t(`propertyPayments.sections.agreements.${key}Empty`, { period: periodLabel }),
                        description: t('propertyPayments.out.chequesEmpty.description'),
                    }}
                />
            </SectionPart>
        );
    });
}
