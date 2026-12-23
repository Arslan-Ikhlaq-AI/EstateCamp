<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Email verification
    |--------------------------------------------------------------------------
    |
    | Whether the code sent to the company's email has to be entered before
    | a company can sign up. Mail has to be really delivered for this (see
    | MAIL_MAILER), or nobody will be able to sign up. While it is off the
    | code can still be sent and entered, but nobody is stopped without it, and
    | an email that was not proved is never sent everyone's passwords.
    |
    */

    'require_email_code' => (bool) env('ONBOARDING_REQUIRE_EMAIL_CODE', true),

    /*
    |--------------------------------------------------------------------------
    | Introduction video
    |--------------------------------------------------------------------------
    |
    | The video about how EstateCamp works, which "How it works" at the top
    | of the sign-up page opens over it. A YouTube, Vimeo or Google Drive link plays in that site's own
    | player; any other address is played as a video file (an .mp4). Leave
    | the address empty to show no video. The minutes are shown with it.
    |
    */

    'intro_video' => [
        'url' => env('ONBOARDING_INTRO_VIDEO_URL'),
        'minutes' => (int) env('ONBOARDING_INTRO_VIDEO_MINUTES', 7),
    ],

];
