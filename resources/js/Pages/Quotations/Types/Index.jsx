import ActionDialog from '@/Components/ActionDialog';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link, router } from '@inertiajs/react';
import { LayoutTemplateIcon, PencilIcon, PlusIcon, ScrollTextIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import TypeCard from '../Partials/TypeCard';

/**
 * The types of quotation the company sends, each shown with the top of its
 * template: write a quotation from one, change its template, or delete it
 * (the quotations already written from it stay).
 */
export default function Index({ types }) {
    const { t } = useTranslation();
    const can = useCan();
    const [deleting, setDeleting] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const title = t('quotations.types.title');

    const addButton = (
        <Button nativeButton={false} render={<Link href={route('quotation-types.create')} />}>
            <PlusIcon data-icon="inline-start" />
            {t('quotations.types.add')}
        </Button>
    );

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: title }]}
                title={title}
                count={types.length}
                description={t('quotations.types.description')}
                actions={addButton}
            />

            <FlashMessages />

            {types.length > 0 ? (
                <section aria-label={title} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {types.map((type) => (
                        <TypeCard key={type.id} type={type}>
                            {can('quotations.create') && (
                                <Button size="sm" nativeButton={false} render={<Link href={route('quotations.create', { type: type.id })} />}>
                                    <ScrollTextIcon data-icon="inline-start" />
                                    {t('quotations.new')}
                                </Button>
                            )}
                            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('quotation-types.edit', type.id)} />}>
                                <PencilIcon data-icon="inline-start" />
                                {t('quotations.types.edit')}
                            </Button>
                            <Button variant="ghost" size="icon-sm" aria-label={t('quotations.types.delete', { name: type.name })} title={t('quotations.actions.delete')} onClick={() => setDeleting(type)} className="ms-auto text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                                <Trash2Icon />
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
                        <EmptyTitle>{t('quotations.types.empty.title')}</EmptyTitle>
                        <EmptyDescription>{t('quotations.types.empty.description')}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>{addButton}</EmptyContent>
                </Empty>
            )}

            <ActionDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('quotations.types.delete', { name: deleting?.name ?? '' })}
                description={deleting?.quotationCount > 0 ? t('quotations.types.deleteHint', { count: deleting.quotationCount }) : t('quotations.types.deleteUnused')}
                submitLabel={t('quotations.actions.delete')}
                destructive
                processing={isDeleting}
                onSubmit={() =>
                    router.delete(route('quotation-types.destroy', deleting.id), {
                        preserveScroll: true,
                        onStart: () => setIsDeleting(true),
                        onFinish: () => {
                            setIsDeleting(false);
                            setDeleting(null);
                        },
                    })
                }
            />
        </DashboardLayout>
    );
}
