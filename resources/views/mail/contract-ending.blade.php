{{--
    A client's contract is about to finish: the company's logo and name, when
    it ends, its details, and two buttons to continue or terminate. It
    carries the company's own name only. Tables and inline styles keep it
    intact in Gmail, Outlook and Apple Mail.
--}}
@php
    $font = "font-family: 'Plus Jakarta Sans', 'Segoe UI', Helvetica, Arial, sans-serif;";
    $initials = collect(preg_split('/\s+/', trim($company->short_name ?: $company->name)))->filter()->take(2)->map(fn (string $word) => mb_strtoupper(mb_substr($word, 0, 1)))->implode('');
    $daysLeft = match ($contract['days_left']) {
        0 => 'Ends today',
        1 => '1 day left',
        default => "{$contract['days_left']} days left",
    };
    $rows = array_filter([
        'Contract number' => $contract['number'],
        'Client' => $contract['client'],
        'Property' => implode(', ', $contract['properties']),
        'Rented' => implode("\n", $contract['units']),
        'People' => $contract['people'] > 0 ? (string) $contract['people'] : null,
        'Start date' => $contract['start'],
        'End date' => $contract['end'],
        'Monthly rent' => $contract['monthly_rent'].($contract['before_vat'] ? ' + VAT' : ''),
    ], filled(...));
@endphp
<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>Your contract {{ $contract['number'] }} ends on {{ $contract['end'] }}</title>
    <style>
        @media (max-width: 620px) {
            .cn-card { width: 100% !important; }
            .cn-pad { padding-left: 22px !important; padding-right: 22px !important; }
            .cn-date { font-size: 28px !important; }
            .cn-choice { display: block !important; width: 100% !important; box-sizing: border-box; }
            .cn-gap { display: block !important; width: 100% !important; height: 12px !important; line-height: 12px !important; }
            .cn-label { width: 112px !important; padding-left: 16px !important; }
            .cn-value { padding-right: 16px !important; }
        }
        .cn-button:hover { opacity: 0.9 !important; }
    </style>
</head>
<body style="margin: 0; padding: 0; background-color: #eef3fa; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%;">
    <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">{{ $daysLeft }}. Please tell us if you want to continue or terminate your contract.&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #eef3fa;">
        <tr>
            <td align="center" style="padding: 32px 12px;">
                <table role="presentation" class="cn-card" width="600" cellpadding="0" cellspacing="0" border="0" style="width: 600px; max-width: 600px; background-color: #ffffff; border: 1px solid #dfe6f1; border-radius: 20px; overflow: hidden;">
                    <tr>
                        <td class="cn-pad" style="padding: 26px 40px;">
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                    @if ($logoPath)
                                        <td valign="middle" style="padding-right: 14px;"><img src="{{ $message->embed($logoPath) }}" height="48" alt="" style="display: block; height: 48px; width: auto; max-width: 160px; border: 0;"></td>
                                    @else
                                        <td valign="middle" style="padding-right: 14px;">
                                            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="48" height="48" align="center" valign="middle" bgcolor="#1e40af" style="width: 48px; height: 48px; border-radius: 12px; background-color: #1e40af; {{ $font }} font-size: 17px; font-weight: 700; color: #ffffff;">{{ $initials }}</td></tr></table>
                                        </td>
                                    @endif
                                    <td valign="middle" style="{{ $font }} font-size: 18px; line-height: 1.3; font-weight: 700; letter-spacing: -0.01em; color: #0b1238;">{{ $company->name }}</td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td class="cn-pad" bgcolor="#1e40af" style="padding: 34px 40px 36px; background-color: #1e40af; background-image: linear-gradient(135deg, #16399c 0%, #1e40af 50%, #1d6fc8 100%); {{ $font }} color: #ffffff;">
                            <p style="margin: 0 0 8px; font-size: 15px; line-height: 1.5; color: #d7e3ff;">Your contract ends on</p>
                            <h1 class="cn-date" style="margin: 0 0 18px; font-size: 34px; line-height: 1.15; font-weight: 700; letter-spacing: -0.02em; color: #ffffff;">{{ $contract['end'] }}</h1>
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#f8e1a0" style="padding: 7px 16px; border-radius: 999px; background-color: #f8e1a0; {{ $font }} font-size: 14px; line-height: 1.3; font-weight: 700; color: #3d2f05;">{{ $daysLeft }}</td></tr></table>
                        </td>
                    </tr>
                    <tr>
                        <td class="cn-pad" style="padding: 32px 40px 8px; {{ $font }} font-size: 16px; line-height: 1.65; color: #3a4366;">
                            <p style="margin: 0 0 12px; color: #0b1238; font-weight: 600;">Dear {{ $contract['client'] ?: 'client' }},</p>
                            <p style="margin: 0;">Thank you for renting with {{ $company->name }}. Your contract with us is close to its end. Please check its details below, then tell us if you want to continue.</p>
                        </td>
                    </tr>
                    <tr>
                        <td class="cn-pad" style="padding: 20px 40px 8px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; border: 1px solid #dfe6f1; border-radius: 14px; border-collapse: separate; background-color: #f8fafd;">
                                @foreach ($rows as $label => $value)
                                    <tr>
                                        <td class="cn-label" width="150" valign="top" style="width: 150px; padding: 13px 8px 13px 22px; {{ $loop->first ? '' : 'border-top: 1px solid #e6ecf5;' }} {{ $font }} font-size: 14px; line-height: 1.5; color: #5b6482;">{{ $label }}</td>
                                        <td class="cn-value" valign="top" style="padding: 13px 22px 13px 8px; {{ $loop->first ? '' : 'border-top: 1px solid #e6ecf5;' }} {{ $font }} font-size: 15px; line-height: 1.5; font-weight: 600; color: #0b1238;">{!! nl2br(e($value)) !!}</td>
                                    </tr>
                                @endforeach
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td class="cn-pad" align="center" style="padding: 28px 40px 0; {{ $font }}">
                            <h2 style="margin: 0 0 18px; font-size: 20px; line-height: 1.35; font-weight: 700; letter-spacing: -0.01em; color: #0b1238;">What would you like to do?</h2>
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%;">
                                <tr>
                                    <td class="cn-choice" width="49%" align="center" bgcolor="#15803d" style="width: 49%; border-radius: 12px; background-color: #15803d;">
                                        <a class="cn-button" href="{{ $continueUrl }}" style="display: block; padding: 16px 12px; border: 1px solid #15803d; border-radius: 12px; {{ $font }} font-size: 16px; line-height: 1.3; font-weight: 700; color: #ffffff; text-decoration: none;">Continue contract</a>
                                    </td>
                                    <td class="cn-gap" width="2%" style="width: 2%; font-size: 0; line-height: 0;">&nbsp;</td>
                                    <td class="cn-choice" width="49%" align="center" bgcolor="#ffffff" style="width: 49%; border-radius: 12px; background-color: #ffffff;">
                                        <a class="cn-button" href="{{ $terminateUrl }}" style="display: block; padding: 16px 12px; border: 1px solid #d9a3a3; border-radius: 12px; {{ $font }} font-size: 16px; line-height: 1.3; font-weight: 700; color: #b42323; text-decoration: none;">Terminate contract</a>
                                    </td>
                                </tr>
                            </table>
                            <p style="margin: 16px 0 0; font-size: 14px; line-height: 1.6; color: #5b6482;">You will be asked to confirm on the next page.</p>
                        </td>
                    </tr>
                    <tr>
                        <td class="cn-pad" style="padding: 30px 40px 34px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%;">
                                <tr>
                                    <td style="padding-top: 22px; border-top: 1px solid #e6ecf5; {{ $font }} font-size: 14px; line-height: 1.7; color: #5b6482;">
                                        <strong style="color: #0b1238;">Questions? Contact {{ $company->name }}</strong>
                                        @if ($company->phone)
                                            <br>Phone: <a href="tel:{{ preg_replace('/[^+\d]/', '', $company->phone) }}" style="color: #1e40af; text-decoration: none;">{{ $company->phone }}</a>
                                        @endif
                                        @if ($company->email)
                                            <br>Email: <a href="mailto:{{ $company->email }}" style="color: #1e40af; text-decoration: none;">{{ $company->email }}</a>
                                        @endif
                                        @if ($address !== '')
                                            <br>{{ $address }}
                                        @endif
                                        @if (! $company->phone && ! $company->email)
                                            <br>Reply to this email and we will help you.
                                        @endif
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
