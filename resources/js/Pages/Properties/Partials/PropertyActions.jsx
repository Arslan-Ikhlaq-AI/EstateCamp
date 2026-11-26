import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { EyeIcon, MoreHorizontalIcon, PencilIcon } from 'lucide-react';

/**
 * The "more" menu for one property: view it, or edit it for those who may.
 * `onImage` styles the trigger for use on top of a cover picture; `className`
 * restyles it, such as boxed beside the quick links in table rows.
 */
export default function PropertyActions({ property, onImage = false, size = 'icon-sm', className }) {
    const { t } = useTranslation();
    const can = useCan();

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        variant={onImage ? 'secondary' : 'ghost'}
                        size={size}
                        aria-label={t('properties.actions.menu', { name: property.name })}
                        className={cn(
                            onImage &&
                                'bg-black/40 text-white backdrop-blur hover:bg-black/60 aria-expanded:bg-black/60 aria-expanded:text-white',
                            className,
                        )}
                    />
                }
            >
                <MoreHorizontalIcon />
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{property.name}</DropdownMenuLabel>
                    <DropdownMenuItem render={<Link href={route('properties.show', property.id)} />}>
                        <EyeIcon />
                        {t('properties.actions.view')}
                    </DropdownMenuItem>
                    {can('properties.edit') && (
                        <DropdownMenuItem render={<Link href={route('properties.edit', property.id)} />}>
                            <PencilIcon />
                            {t('properties.actions.edit')}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
