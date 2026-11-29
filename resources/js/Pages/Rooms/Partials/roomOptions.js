import { useTranslation } from '@/hooks/use-translation';
import {
    AirVentIcon,
    BanIcon,
    BathIcon,
    BedDoubleIcon,
    BriefcaseBusinessIcon,
    Building2Icon,
    CircleCheckIcon,
    CirclePauseIcon,
    CookingPotIcon,
    DoorOpenIcon,
    FenceIcon,
    LockIcon,
    ShirtIcon,
    ShowerHeadIcon,
    TvIcon,
    WifiIcon,
    WrenchIcon,
} from 'lucide-react';

/**
 * The room filters in toolbar order, keyed as in the query string.
 */
export const ROOM_FACET_KEYS = ['properties', 'clients', 'status', 'availability'];

export const AMENITY_ICONS = {
    air_conditioning: AirVentIcon,
    wifi: WifiIcon,
    attached_bathroom: ShowerHeadIcon,
    shared_bathroom: BathIcon,
    bunk_beds: BedDoubleIcon,
    lockers: LockIcon,
    wardrobe: ShirtIcon,
    kitchenette: CookingPotIcon,
    balcony: FenceIcon,
    tv: TvIcon,
};

const STATUS_ICONS = {
    active: CircleCheckIcon,
    under_maintenance: WrenchIcon,
    inactive: CirclePauseIcon,
};

/**
 * Each room filter's options with a translated label, an icon and the number
 * of rooms it would show.
 */
export function useRoomFacetOptions(facets) {
    const { t } = useTranslation();

    return {
        properties: facets.properties.map((option) => ({ ...option, icon: Building2Icon })),
        clients: facets.clients.map((option) => ({ ...option, icon: BriefcaseBusinessIcon })),
        status: facets.status.map((option) => ({
            ...option,
            label: t(`status.${option.value}`),
            icon: STATUS_ICONS[option.value],
        })),
        availability: facets.availability.map((option) => ({
            ...option,
            label: t(`roomList.availability.${option.value}`),
            icon: option.value === 'full' ? BanIcon : DoorOpenIcon,
        })),
    };
}
