import DataTable from '@/Components/DataTable';
import { SectionCard } from '@/Components/DetailCards';
import PostButton from '@/Components/PostButton';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import { CircleCheckIcon, IdCardIcon, UserMinusIcon, UserPlusIcon } from 'lucide-react';

/**
 * The occupants of a client contract or short-term rental: the people
 * added by name, against the number of people it is for. People are added
 * on the Occupants page (opened with this agreement chosen) and can be
 * taken off here. Nobody checks in.
 *
 * @param {{ occupants: Array<{ id: number, name: string, phone: ?string, idType: ?string, idNumber: ?string, nationality: ?string, employeeNumber: ?string }>, people: number, canAdd: boolean, canTakeOff: boolean, agreement: string }} props
 *   `agreement` is the value the Occupants page filters by, such as "contract:12".
 */
export default function AgreementOccupants({ occupants, people, canAdd, canTakeOff, agreement }) {
    const { t, formatNumber } = useTranslation();
    const can = useCan();
    const isFull = occupants.length >= people;

    return (
        <SectionCard
            icon={IdCardIcon}
            title={t('leasing.agreementOccupants.title')}
            description={t('leasing.agreementOccupants.description', { count: people, placed: formatNumber(occupants.length), people: formatNumber(people) })}
            flush
            action={
                canAdd && !isFull ? (
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('occupants.create', { agreement, back: 1 })} />}>
                        <UserPlusIcon data-icon="inline-start" />
                        {t('leasing.agreementOccupants.add')}
                    </Button>
                ) : isFull && people > 0 ? (
                    <span className="flex items-center gap-1.5 text-sm font-medium text-success">
                        <CircleCheckIcon className="size-4" />
                        {t('leasing.agreementOccupants.full')}
                    </span>
                ) : null
            }
        >
            {people > 0 && (
                <div className="px-4 py-3 sm:px-5 lg:px-6">
                    <Progress value={Math.min(100, (occupants.length / people) * 100)} aria-label={t('leasing.agreementOccupants.title')} />
                </div>
            )}
            {occupants.length === 0 ? (
                <div className="flex flex-col gap-1 border-t px-4 py-5 text-sm sm:px-5 lg:px-6">
                    <p className="font-medium">{t('leasing.agreementOccupants.empty')}</p>
                    {canAdd && <p className="text-muted-foreground">{t('leasing.agreementOccupants.emptyHint', { people: formatNumber(people) })}</p>}
                </div>
            ) : (
                <DataTable
                    rows={occupants}
                    columns={[
                        {
                            id: 'name',
                            header: t('leasing.agreementOccupants.columns.name'),
                            cell: (person) => (
                                <div className="flex flex-col">
                                    {can('occupants.edit') ? (
                                        <Link href={route('occupants.edit', person.id)} dir="auto" className="font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                            {person.name}
                                        </Link>
                                    ) : (
                                        <span dir="auto" className="font-medium">
                                            {person.name}
                                        </span>
                                    )}
                                    <span className="text-xs text-muted-foreground tabular-nums">{person.phone || '—'}</span>
                                </div>
                            ),
                        },
                        {
                            id: 'id',
                            header: t('leasing.agreementOccupants.columns.id'),
                            cell: (person) => (
                                <div className="flex flex-col">
                                    <span className="font-mono text-[0.8125rem]">{person.idNumber || '—'}</span>
                                    <span className="text-xs text-muted-foreground">
                                        {[person.idType && t(`leasing.idTypes.${person.idType}`), person.nationality].filter(Boolean).join(' · ')}
                                    </span>
                                </div>
                            ),
                        },
                        {
                            id: 'employeeNumber',
                            header: t('leasing.agreementOccupants.columns.employeeNumber'),
                            cell: (person) => <span className="font-mono text-[0.8125rem]">{person.employeeNumber || '—'}</span>,
                        },
                    ]}
                    actions={
                        canTakeOff
                            ? (person) => (
                                  <PostButton variant="ghost" size="sm" method="put" href={route('occupants.place', person.id)} data={{ agreement: '' }} icon={UserMinusIcon}>
                                      {t('leasing.agreementOccupants.takeOff')}
                                  </PostButton>
                              )
                            : undefined
                    }
                />
            )}
            {occupants.length > 0 && can('occupants.view') && (
                <div className="border-t px-4 py-3 text-sm sm:px-5 lg:px-6">
                    <Link href={route('occupants.index', { agreements: [agreement] })} className="text-muted-foreground underline-offset-4 hover:text-brand-ink hover:underline">
                        {t('leasing.agreementOccupants.openList')}
                    </Link>
                </div>
            )}
        </SectionCard>
    );
}
