<?php

/*
|--------------------------------------------------------------------------
| Plans
|--------------------------------------------------------------------------
|
| The plans a company chooses from when it signs up, with their prices in
| dirhams a month, without VAT. They are the ones on the website's pricing
| page (`pricing` in config/estatecamp.php of EstateCamp-Website): change
| both together.
|
| A company gets its plan's limits copied to its own record, where the
| platform admin can change them for it alone (see HasPlan). Changing a plan
| here is for companies that sign up afterwards.
|
| - units: the most rooms, shops and apartments together, null for no limit.
| - users: people who manage, null for no limit; staff who only see their
|   own pages are not counted.
| - ai_questions: ECScout questions a day, the whole company together.
| - pages_off: pages of config/permissions.php the plan does not have.
|
*/

return [

    // The offer takes this many percent off and ends by itself after its last day. Null for none.
    'offer' => [
        'monthly_off' => 30,
        'yearly_off' => 50,
        'last_day' => '2027-01-10',
    ],

    'timezone' => 'Asia/Dubai',

    // Every plan starts with this many months free; the paid month or year runs on after them.
    'free_months' => 1,

    // How many months a year paid at once costs when no offer runs.
    'yearly_months' => 10,

    // The one chosen when nobody chose one yet.
    'default' => 'basic',

    'plans' => [
        'basic' => [
            'name' => 'Basic',
            'monthly' => 999,
            'units' => 1000,
            'users' => 5,
            'ai_questions' => 10,
            'team_chat' => false,
            'pages_off' => ['quotations', 'salaries', 'staff', 'attendance', 'leave', 'payroll', 'report_salaries'],
        ],
        'professional' => [
            'name' => 'Professional',
            'monthly' => 1999,
            'units' => 3000,
            'users' => 25,
            'ai_questions' => 50,
            'team_chat' => true,
            'pages_off' => [],
        ],
        'business' => [
            'name' => 'Business',
            'monthly' => 4900,
            'units' => 5000,
            'users' => 50,
            'ai_questions' => 100,
            'team_chat' => true,
            'pages_off' => [],
        ],
        'enterprise' => [
            'name' => 'Enterprise',
            'monthly' => 10000,
            'units' => null,
            'users' => null,
            'ai_questions' => 200,
            'team_chat' => true,
            'pages_off' => [],
        ],
    ],

];
