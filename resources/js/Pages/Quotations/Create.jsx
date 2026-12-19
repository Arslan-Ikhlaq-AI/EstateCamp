import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import { ArrowRightIcon, LayoutTemplateIcon, PlusIcon } from 'lucide-react';
import TypeCard from './Partials/TypeCard';

/**
 * The first step of a new quotation: choosing its type. Each type shows
 * the top of its template; pressing one opens the editor on that template.
 * A company with no types yet is sent to add its first one.
 */
export default function Create({ types }) {
    const { t } = useTranslation();
    const can = useCan();
    const title = t('quotations.new');

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: title }]}
                title={title}
                description={t('quotations.create.description')}
                actions={
                    can('quotations.types') && (
                        <Button variant="outline" nativeButton={false} render={<Link href={route('quotation-types.index')} />}>
                            <LayoutTemplateIcon data-icon="inline-start" />
                            {t('quotations.types.title')}
                        </Button>
                    )
                }
            />

            {types.length > 0 ? (
                <section aria-label={t('quotations.create.choose')} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {types.map((type) => (
                        <TypeCard key={type.id} type={type}>
                            <Button nativeButton={false} render={<Link href={route('quotations.create', { type: type.id })} />}>
                                {t('quotations.create.use')}
                                <ArrowRightIcon data-icon="inline-end" className="rtl:-scale-x-100" />
                            </Button>
                        </TypeCard>
                    ))}
                </section>
            ) : (
                <Empty className="border bg-card py-16 shadow-(--card-shadow)">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <LayoutTemplateIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t('quotations.create.noTypes.title')}</EmptyTitle>
                        <EmptyDescription>{t(can('quotations.types') ? 'quotations.create.noTypes.description' : 'quotations.create.noTypes.ask')}</EmptyDescription>
                    </EmptyHeader>
                    {can('quotations.types') && (
                        <EmptyContent>
                            <Button nativeButton={false} render={<Link href={route('quotation-types.create')} />}>
                                <PlusIcon data-icon="inline-start" />
                                {t('quotations.types.add')}
                            </Button>
                        </EmptyContent>
                    )}
                </Empty>
            )}
        </DashboardLayout>
    );
}
