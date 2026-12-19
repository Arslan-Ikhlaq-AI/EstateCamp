import { useTranslation } from '@/hooks/use-translation';
import { templateBlanks } from '@/lib/quotation-html';
import { useMemo } from 'react';
import DocumentFrame from './DocumentFrame';

/**
 * A type of quotation as a card: the top of its template as a small
 * picture, its name, what it is for, how many blanks its template has and
 * how many quotations were written from it, then `children` (its buttons).
 * `type` is `{ name, description, templateHtml, quotationCount }`.
 */
export default function TypeCard({ type, children }) {
    const { t } = useTranslation();
    const blankCount = useMemo(() => templateBlanks(type.templateHtml).length, [type.templateHtml]);

    return (
        <article className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-(--card-shadow) ring-1 ring-slate-200 dark:ring-border">
            <div className="border-b border-slate-200 bg-slate-100 px-5 pt-5 dark:border-border dark:bg-muted/40">
                <DocumentFrame html={type.templateHtml} title={type.name} thumbnail className="h-56 rounded-t-md shadow-(--card-shadow) ring-1 ring-slate-200" />
            </div>
            <div className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex flex-col gap-1">
                    <h2 dir="auto" className="font-display text-lg font-extrabold tracking-tight text-heading">
                        {type.name}
                    </h2>
                    {type.description && (
                        <p dir="auto" className="text-sm text-pretty text-muted-foreground">
                            {type.description}
                        </p>
                    )}
                </div>
                <p className="text-xs text-muted-foreground">
                    {t('quotations.types.blankCount', { count: blankCount })} · {t('quotations.types.quotationCount', { count: type.quotationCount })}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">{children}</div>
            </div>
        </article>
    );
}
