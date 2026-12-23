@extends('mail.layout')

@php
    $created = trans_choice('{1} 1 user has been created|[2,*] :count users have been created', $users->count());
    $label = 'padding: 12px 0 12px 18px; font-size: 13px; line-height: 1.4; font-weight: 600; color: #5b6482;';
    $value = 'padding: 12px 18px 12px 12px; line-height: 1.4; word-break: break-word; overflow-wrap: anywhere;';
@endphp

@section('title', 'Thank you for registering')

@section('preheader', "Welcome to ".config('app.name').'.'.($plan ? " Your {$plan['name']} plan runs from {$plan['startsOn']} to {$plan['endsOn']}".($plan['freeUntil'] ? ", free until {$plan['freeUntil']}." : '.') : '')." {$created} for {$company->name}.")

@section('eyebrow', 'Welcome to '.config('app.name'))

@section('headline')
    Thank you for
    <span style="font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-weight: 400; color: #f8e1a0;">registering.</span>
@endsection

@section('content')
    <p style="margin: 0 0 14px;">Hello <strong style="color: #0b1238;">{{ $company->name }}</strong>,</p>
    <p style="margin: 0;">
        Thank you for registering, and welcome to {{ config('app.name') }}! We are glad to have you with us.
        Your workspace is ready, and everything you need to get started is below.
    </p>

    <h2 style="margin: 32px 0 12px; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; color: #0b1238;">Company details</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f6f8fc; border: 1px solid #e0e4ed; border-radius: 16px;">
        @if ($company->logo_url)
            <tr>
                <td style="padding: 20px 24px 4px;">
                    <img src="{{ url($company->logo_url) }}" height="52" alt="{{ $company->name }}" style="display: block; height: 52px; width: auto; max-width: 180px; border: 0; border-radius: 10px;">
                </td>
            </tr>
        @endif
        <tr>
            <td style="padding: 8px 24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    @include('mail.partials.detail-row', ['first' => true, 'label' => 'Company name', 'value' => $company->name])
                    @include('mail.partials.detail-row', ['label' => 'Email', 'value' => $company->email])
                    @if ($company->phone)
                        @include('mail.partials.detail-row', ['label' => 'Phone number', 'value' => $company->phone])
                    @endif
                </table>
            </td>
        </tr>
    </table>

    @if ($plan)
        <h2 style="margin: 36px 0 12px; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; color: #0b1238;">Your plan</h2>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff; border: 1px solid #d5dbe8; border-radius: 16px; border-collapse: separate; overflow: hidden;">
            <tr>
                <td bgcolor="#000851" style="padding: 18px 24px; background-color: #000851; border-radius: 15px 15px 0 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                            <td valign="middle">
                                <p style="margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #a9b4e6;">Selected plan</p>
                                <p style="margin: 4px 0 0; font-size: 22px; font-weight: 700; line-height: 1.2; color: #ffffff;">{{ $plan['name'] }}</p>
                            </td>
                            <td align="right" valign="middle" style="padding-left: 8px; white-space: nowrap;">
                                <span style="display: inline-block; padding: 5px 12px; border-radius: 999px; background-color: #f8e1a0; font-size: 12px; font-weight: 700; color: #6b4a00;">{{ $plan['billing'] }}</span>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
            <tr>
                <td style="padding: 8px 24px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        @include('mail.partials.detail-row', ['first' => true, 'label' => 'Price', 'value' => $plan['price']])
                        @include('mail.partials.detail-row', ['label' => 'Rooms, shops & apartments', 'value' => $plan['units']])
                    </table>
                </td>
            </tr>
            @if ($plan['freeUntil'])
                <tr>
                    <td style="padding: 0 24px 8px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #fdf3d6; border: 1px solid #f3d27a; border-radius: 12px; border-collapse: separate;">
                            <tr>
                                <td style="padding: 14px 16px;">
                                    <p style="margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #6b4a00;">&#127873; Your first month is free</p>
                                    <p style="margin: 4px 0 0; font-size: 15px; line-height: 1.5; color: #0b1238;">
                                        Free from <strong>{{ $plan['startsOn'] }}</strong> to <strong>{{ $plan['freeUntil'] }}</strong>.<br>
                                        First payment: <strong>{{ $plan['firstPayment'] }}</strong>.
                                    </p>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
            @endif
            <tr>
                <td style="padding: 4px 24px 22px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                            <td width="48%" valign="top" style="width: 48%; padding: 14px 16px; background-color: #e9f8ef; border-radius: 12px;">
                                <p style="margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #1d7a45;">Starts on</p>
                                <p style="margin: 4px 0 0; font-size: 16px; font-weight: 700; color: #0b1238;">{{ $plan['startsOn'] }}</p>
                            </td>
                            <td width="4%" style="width: 4%; font-size: 0; line-height: 0;">&nbsp;</td>
                            <td width="48%" valign="top" style="width: 48%; padding: 14px 16px; background-color: #fdeeee; border-radius: 12px;">
                                <p style="margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #b42318;">Ends on</p>
                                <p style="margin: 4px 0 0; font-size: 16px; font-weight: 700; color: #0b1238;">{{ $plan['endsOn'] }}</p>
                            </td>
                        </tr>
                    </table>
                    <p style="margin: 14px 0 0; font-size: 13px; line-height: 1.55; color: #5b6482;">
                        Your plan includes {{ $plan['endsOn'] }}. To keep signing in after that day, renew it before then by writing to
                        <a href="mailto:{{ config('services.support.email') }}" style="color: #0b72a8; text-decoration: none;">{{ config('services.support.email') }}</a>.
                    </p>
                </td>
            </tr>
        </table>
    @endif

    <h2 style="margin: 36px 0 12px; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; color: #0b1238;">Sign-in details</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 16px; background-color: #e6f6fc; border-radius: 14px;">
        <tr>
            <td style="padding: 14px 18px; font-size: 15px; line-height: 1.5; color: #0b3a5c;">
                <strong style="color: #000851;">{{ $created }}</strong> for your company.
                @if ($passwords)
                    Use the username and password of each person to sign in.
                @else
                    Each person has been emailed their own password.
                @endif
            </td>
        </tr>
    </table>

    @foreach ($users as $person)
        <table role="presentation" class="ec-person" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 16px; background-color: #ffffff; border: 1px solid #d5dbe8; border-radius: 16px; border-collapse: separate; overflow: hidden;">
            <tr>
                <td colspan="2" bgcolor="#f6f8fc" style="padding: 14px 18px; background-color: #f6f8fc; border-radius: 15px 15px 0 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                            <td width="32" valign="middle" style="width: 32px;">
                                <div style="width: 30px; height: 30px; border-radius: 15px; background-color: #000851; color: #ffffff; font-size: 13px; font-weight: 700; line-height: 30px; text-align: center;">{{ $loop->iteration }}</div>
                            </td>
                            <td valign="middle" style="padding-left: 12px; font-size: 16px; font-weight: 700; line-height: 1.35; color: #0b1238;">{{ $person['name'] }}</td>
                            <td align="right" valign="middle" style="padding-left: 8px; white-space: nowrap;">
                                <span style="display: inline-block; padding: 4px 11px; border-radius: 999px; background-color: {{ $loop->first ? '#fff3cf' : '#e6f6fc' }}; font-size: 12px; font-weight: 700; color: {{ $loop->first ? '#8a5a00' : '#0b72a8' }};">{{ $person['role'] }}</span>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
            <tr>
                <td class="ec-label" width="150" valign="middle" style="width: 150px; border-top: 1px solid #e7ebf3; {{ $label }}">Username</td>
                <td class="ec-copy ec-value" valign="middle" style="border-top: 1px solid #e7ebf3; {{ $value }} font-size: 15px; font-weight: 600; color: #0b1238;"><a href="mailto:{{ $person['email'] }}" style="color: #0b1238; text-decoration: none;">{{ $person['email'] }}</a></td>
            </tr>
            <tr>
                <td class="ec-label" width="150" valign="middle" style="width: 150px; border-top: 1px solid #e7ebf3; {{ $label }}">{{ $person['isGenerated'] ? 'Temporary password' : 'Password' }}</td>
                @if ($person['password'] !== null)
                    <td class="ec-copy ec-value" valign="middle" style="border-top: 1px solid #e7ebf3; {{ $value }} font-family: 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace; font-size: 16px; font-weight: 700; color: #000851;">{{ $person['password'] }}</td>
                @else
                    <td class="ec-value" valign="middle" style="border-top: 1px solid #e7ebf3; {{ $value }} font-size: 14px; color: #7a829e;">Sent to their own email</td>
                @endif
            </tr>
        </table>
    @endforeach

    @include('mail.partials.button', ['url' => $company->workspaceUrl(), 'label' => 'Sign in to your workspace'])
    <p style="margin: 10px 0 0; font-size: 13px; color: #5b6482; word-break: break-all;">Or open <a href="{{ $company->workspaceUrl() }}" target="_blank" style="color: #0b72a8; text-decoration: none;">{{ Str::after($company->workspaceUrl(), '://') }}</a></p>

    @if ($passwords)
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top: 26px; background-color: #fff8e6; border: 1px solid #f8e1a0; border-radius: 14px;">
            <tr>
                <td style="padding: 16px 20px; font-size: 14px; line-height: 1.6; color: #6b4a00;">
                    <strong style="color: #8a5a00;">Keep this email private.</strong>
                    Anyone who has it can sign in as your team. Delete it once everyone has signed in and changed their password.
                </td>
            </tr>
        </table>
    @endif
@endsection

@section('footer')
    You are receiving this because {{ $company->email }} was given as the company email for {{ $company->name }}.
    @if ($company->terms_accepted_at)
        <br>
        <a href="{{ route('terms') }}" target="_blank" style="color: #0b72a8; text-decoration: none;">Terms of Service</a> version {{ $company->terms_version }} accepted on {{ $company->terms_accepted_at->timezone($company->timezone)->format('j M Y, H:i') }}.
    @endif
@endsection
