@extends('mail.layout')

@section('title', 'Your verification code')

@section('preheader', "Enter {$code} to verify your email. It works for {$minutes} minutes.")

@section('eyebrow', 'Verify your email')

@section('headline')
    Your code is
    <span style="font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-weight: 400; color: #f8e1a0;">here.</span>
@endsection

@section('content')
    <p style="margin: 0 0 22px;">Enter this code on the sign-up page to verify your email and carry on setting up your company.</p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <td class="ec-copy" align="center" style="padding: 22px 18px; background-color: #f6f8fc; border: 1px dashed #1cb5e0; border-radius: 16px; font-family: 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace; font-size: 34px; font-weight: 700; letter-spacing: 0.28em; color: #000851;">{{ $code }}</td>
        </tr>
    </table>

    <p style="margin: 22px 0 0; font-size: 14px; color: #5b6482;">
        It works for {{ $minutes }} minutes. Never share it: {{ config('app.name') }} will not ask for it by phone or message.
    </p>
@endsection

@section('footer')
    You are receiving this because someone entered this email to sign a company up on {{ config('app.name') }}.
    If it was not you, ignore this email.
@endsection
