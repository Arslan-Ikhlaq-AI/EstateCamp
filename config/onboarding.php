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

];
