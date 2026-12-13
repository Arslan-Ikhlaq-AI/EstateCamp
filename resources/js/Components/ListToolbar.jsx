import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
} from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import {
    ArrowDownNarrowWideIcon,
    ArrowDownWideNarrowIcon,
    ArrowUpDownIcon,
    Columns3Icon,
    LayoutGridIcon,
    ListIcon,
    SearchIcon,
    XIcon,
} from 'lucide-react';
import { useEffect } from 'react';

/**
 * Building blocks for a list page's toolbar: search, sorting, column
 * visibility and the list/grid switch.
 */

const isTyping = (element) =>
    element instanceof HTMLElement &&
    (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName));

/**
 * A search box that also takes focus when "/" is pressed anywhere on the page.
 * `className` replaces its default widths.
 */
export function ListSearch({ id, value, onChange, placeholder, label, isLoading, className = 'w-full sm:w-64 2xl:w-80' }) {
    const { t } = useTranslation();

    useEffect(() => {
        const focusSearch = (event) => {
            if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) {
                return;
            }

            event.preventDefault();
            document.getElementById(id)?.focus();
        };

        window.addEventListener('keydown', focusSearch);

        return () => window.removeEventListener('keydown', focusSearch);
    }, [id]);

    return (
        <InputGroup
            className={cn(
                'h-9 rounded-full border-slate-200 bg-card ps-1 shadow-[0_1px_2px_rgb(11_26_92/0.05)] has-[[data-slot=input-group-control]:focus-visible]:border-brand-blue/40 dark:border-border [&_input]:font-medium [&_input]:placeholder:font-normal [&_input]:placeholder:text-slate-400',
                className,
            )}
        >
            <InputGroupAddon>
                <SearchIcon className="text-brand-royal dark:text-brand-cyan" />
            </InputGroupAddon>
            <InputGroupInput
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => event.key === 'Escape' && value && onChange('')}
                placeholder={placeholder}
                aria-label={label}
                autoComplete="off"
                enterKeyHint="search"
            />
            <InputGroupAddon align="inline-end">
                {isLoading && <Spinner />}
                {!isLoading && value && (
                    <InputGroupButton
                        size="icon-xs"
                        aria-label={t('properties.toolbar.clearSearch')}
                        onClick={() => onChange('')}
                    >
                        <XIcon />
                    </InputGroupButton>
                )}
                {!isLoading && !value && <Kbd className="hidden sm:inline-flex">/</Kbd>}
            </InputGroupAddon>
        </InputGroup>
    );
}

/**
 * @param {{ options: Array<{ value: string, label: string }>, sort: string, direction: string, onSortChange: (sort: string, direction: string) => void }} props
 */
export function SortMenu({ options, sort, direction, onSortChange }) {
    const { t } = useTranslation();
    const current = options.find((option) => option.value === sort);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="h-9 rounded-full border-slate-200 bg-card px-3.5 font-semibold text-slate-700 shadow-[0_1px_2px_rgb(11_26_92/0.05)] hover:border-brand-blue/30 hover:bg-blue-50 hover:text-brand-royal aria-expanded:border-brand-blue/30 aria-expanded:bg-blue-50 aria-expanded:text-brand-royal dark:border-border dark:text-foreground [&_svg]:text-brand-royal dark:[&_svg]:text-brand-cyan" />}>
                <ArrowUpDownIcon data-icon="inline-start" />
                <span className="hidden xl:inline">{t('properties.toolbar.sort')}:</span>
                <span className="font-semibold text-brand-royal xl:-ms-0.5 dark:text-brand-cyan">{current?.label}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>{t('properties.toolbar.sortBy')}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={sort} onValueChange={(value) => onSortChange(value, direction)}>
                        {options.map((option) => (
                            <DropdownMenuRadioItem key={option.value} value={option.value}>
                                {option.label}
                            </DropdownMenuRadioItem>
                        ))}
                    </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                    <DropdownMenuLabel>{t('properties.toolbar.order')}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={direction} onValueChange={(value) => onSortChange(sort, value)}>
                        <DropdownMenuRadioItem value="asc">
                            <ArrowDownNarrowWideIcon />
                            {t('properties.toolbar.ascending')}
                        </DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="desc">
                            <ArrowDownWideNarrowIcon />
                            {t('properties.toolbar.descending')}
                        </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * @param {{ columns: Array<{ id: string, label: string }>, hiddenColumns: string[], onHiddenColumnsChange: (ids: string[]) => void }} props
 */
export function ColumnsMenu({ columns, hiddenColumns, onHiddenColumnsChange }) {
    const { t } = useTranslation();

    return (
        <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="h-9 rounded-full border-slate-200 bg-card px-3.5 font-semibold text-slate-700 shadow-[0_1px_2px_rgb(11_26_92/0.05)] hover:border-brand-blue/30 hover:bg-blue-50 hover:text-brand-royal aria-expanded:border-brand-blue/30 aria-expanded:bg-blue-50 aria-expanded:text-brand-royal dark:border-border dark:text-foreground [&_svg]:text-brand-royal dark:[&_svg]:text-brand-cyan" aria-label={t('properties.toolbar.columns')} />}>
                <Columns3Icon data-icon="inline-start" />
                <span className="hidden 2xl:inline">{t('properties.toolbar.columns')}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>{t('properties.toolbar.toggleColumns')}</DropdownMenuLabel>
                    {columns.map((column) => (
                        <DropdownMenuCheckboxItem
                            key={column.id}
                            checked={!hiddenColumns.includes(column.id)}
                            onCheckedChange={(isChecked) =>
                                onHiddenColumnsChange(
                                    isChecked
                                        ? hiddenColumns.filter((id) => id !== column.id)
                                        : [...hiddenColumns, column.id],
                                )
                            }
                        >
                            {column.label}
                        </DropdownMenuCheckboxItem>
                    ))}
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function LayoutToggle({ layout, onLayoutChange }) {
    const { t } = useTranslation();

    const layouts = [
        { value: 'list', icon: ListIcon, label: t('properties.toolbar.list') },
        { value: 'grid', icon: LayoutGridIcon, label: t('properties.toolbar.grid') },
    ];

    return (
        <ToggleGroup
            aria-label={t('properties.toolbar.layout')}
            spacing={0}
            value={[layout]}
            onValueChange={([value]) => value && onLayoutChange(value)}
            className="gap-0.5 rounded-full bg-card p-0.5 shadow-[0_1px_2px_rgb(11_26_92/0.05)] ring-1 ring-slate-200 dark:ring-border"
        >
            {layouts.map(({ value, icon: Icon, label }) => (
                <Tooltip key={value}>
                    <TooltipTrigger
                        render={
                            <ToggleGroupItem
                                value={value}
                                aria-label={label}
                                className="size-8 min-w-8 rounded-full! px-0 text-slate-500 hover:bg-blue-50 hover:text-brand-royal aria-pressed:bg-brand-royal aria-pressed:text-white aria-pressed:shadow-md aria-pressed:shadow-brand-royal/25 aria-pressed:hover:bg-brand-royal dark:aria-pressed:bg-brand-cyan dark:aria-pressed:text-brand-navy"
                            />
                        }
                    >
                        <Icon />
                    </TooltipTrigger>
                    <TooltipContent>{label}</TooltipContent>
                </Tooltip>
            ))}
        </ToggleGroup>
    );
}
