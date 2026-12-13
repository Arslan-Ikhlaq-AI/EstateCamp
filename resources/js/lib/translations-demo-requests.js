/**
 * UI strings for the demo requests page, where platform admins follow up
 * the people who asked for a demo on the EstateCamp website. Merged into
 * `translations` under the `demoRequests` key.
 */
export const demoRequests = {
    en: {
        title: 'Demo requests',
        description: 'People who asked for a demo on the EstateCamp website. Reach out, then move each one along.',
        filter: 'Show requests',
        all: 'All',
        statuses: { new: 'New', contacted: 'Contacted', closed: 'Closed' },
        stats: {
            new: 'Waiting for a reply',
            newDetail: 'Asked, not yet contacted',
            contacted: 'Contacted',
            contactedDetail: 'Spoken to, still open',
            closed: 'Closed',
            closedDetail: 'Done, booked or not a fit',
        },
        rooms: { up_to_50: 'Up to 50 rooms', '51_to_200': '51–200 rooms', '201_to_500': '201–500 rooms', over_500: 'Over 500 rooms' },
        received: 'Received {date}',
        contactedOn: 'Contacted {date}',
        noMessage: 'No message',
        changeStatus: 'Status of {name}’s request',
        email: 'Email {name}',
        call: 'Call {name}',
        empty: {
            title: 'No demo requests yet',
            description: 'When someone books a demo on the website, they show up here.',
        },
        emptyFiltered: {
            title: 'Nothing here',
            description: 'No request has this status right now.',
        },
    },
    ar: {
        title: 'طلبات العرض التوضيحي',
        description: 'من طلبوا عرضًا توضيحيًا على موقع EstateCamp. تواصل معهم، ثم انقل كل طلب إلى مرحلته التالية.',
        filter: 'عرض الطلبات',
        all: 'الكل',
        statuses: { new: 'جديد', contacted: 'تم التواصل', closed: 'مغلق' },
        stats: {
            new: 'بانتظار الرد',
            newDetail: 'طلبوا ولم يتم التواصل بعد',
            contacted: 'تم التواصل',
            contactedDetail: 'تحدثنا معهم، وما زال مفتوحًا',
            closed: 'مغلق',
            closedDetail: 'منتهٍ، تم الحجز أو غير مناسب',
        },
        rooms: { up_to_50: 'حتى 50 غرفة', '51_to_200': '51–200 غرفة', '201_to_500': '201–500 غرفة', over_500: 'أكثر من 500 غرفة' },
        received: 'وصل في {date}',
        contactedOn: 'تم التواصل في {date}',
        noMessage: 'لا توجد رسالة',
        changeStatus: 'حالة طلب {name}',
        email: 'راسل {name}',
        call: 'اتصل بـ {name}',
        empty: {
            title: 'لا توجد طلبات بعد',
            description: 'عندما يحجز أحدهم عرضًا توضيحيًا على الموقع، سيظهر هنا.',
        },
        emptyFiltered: {
            title: 'لا شيء هنا',
            description: 'لا يوجد طلب بهذه الحالة الآن.',
        },
    },
};
