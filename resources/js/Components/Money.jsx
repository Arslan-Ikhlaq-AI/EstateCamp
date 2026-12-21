import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { isLargeAmount, useTranslation } from '@/hooks/use-translation';
import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';

/**
 * Every shortened amount shares this one tooltip, so a long list of
 * millions costs no more than a single one.
 */
const exactAmount = TooltipPrimitive.createHandle();

/**
 * The shared tooltip itself, placed once in the dashboard layout. The exact
 * amount is only written when it opens.
 */
export function ExactAmountTooltip() {
    return <Tooltip handle={exactAmount}>{({ payload }) => <TooltipContent className="text-sm font-semibold tabular-nums">{payload?.()}</TooltipContent>}</Tooltip>;
}

/**
 * A sentence with money in it. `text` is given the function that writes an
 * amount: amounts of a million or more come out short (AED 7.74M), and
 * hovering the sentence shows it with every digit. With only smaller
 * amounts it is plain text, with nothing added to the page. `whole` leaves
 * out the fils.
 */
export function MoneyText({ currency, whole = false, text }) {
    const { formatCurrency, formatMoney, formatExactMoney } = useTranslation();
    const format = whole ? formatCurrency : formatMoney;
    let isShortened = false;
    const shown = text((value) => {
        isShortened ||= isLargeAmount(value);

        return format(value, currency);
    });

    if (!isShortened) {
        return shown;
    }

    return (
        // The empty title keeps a title further out from showing over the exact amount.
        <TooltipTrigger
            handle={exactAmount}
            payload={() => text((value) => formatExactMoney(value, currency))}
            delay={100}
            render={<span title="" className="cursor-help in-[a]:cursor-pointer" />}
        >
            {shown}
        </TooltipTrigger>
    );
}

/**
 * One amount of money: a million or more is shown short (AED 7.74M), with
 * the exact amount on hover.
 */
export default function Money({ value, currency, whole = false }) {
    return <MoneyText currency={currency} whole={whole} text={(money) => money(value)} />;
}
