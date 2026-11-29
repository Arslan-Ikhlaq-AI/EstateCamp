import { Button } from '@/components/ui/button';
import { Link } from '@inertiajs/react';
import { ArrowRightIcon } from 'lucide-react';

/**
 * A quiet link in a section's header to the page that section comes from,
 * such as the room allocation or the head lease.
 */
export default function SectionLink({ href, children }) {
    return (
        <Button variant="ghost" size="sm" className="text-brand-ink hover:text-brand-ink" nativeButton={false} render={<Link href={href} />}>
            {children}
            <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
        </Button>
    );
}
