@extends('mail.layout')

@section('title', $ticket->subject)

@section('preheader', $answer ? 'The EstateCamp team answered your ticket.' : 'Your message reached the EstateCamp team.')

@section('eyebrow', "Support ticket {$ticket->number()}")

@section('headline', $answer ? 'We answered your message' : 'We got your message')

@section('content')
    <p style="margin: 0 0 18px;">Hi {{ $ticket->user->name }},</p>

    @if ($answer)
        <p style="margin: 0 0 18px;">This is our answer about “{{ $ticket->subject }}”:</p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
                <td class="ec-copy" style="padding: 18px 20px; background-color: #f6f8fc; border: 1px solid #e7ebf3; border-radius: 14px; font-size: 15px; line-height: 1.6; white-space: pre-line;">{{ $answer->body }}</td>
            </tr>
        </table>
    @else
        <p style="margin: 0;">Thank you for writing to us about “{{ $ticket->subject }}”. Our team will answer you on the ticket and by email.</p>
    @endif

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top: 24px;">
        <tr>
            <td style="border-radius: 12px; background-color: #1e40af;">
                <a href="{{ route('support.show', $ticket) }}" style="display: inline-block; padding: 13px 26px; font-size: 15px; font-weight: 700; color: #ffffff; text-decoration: none;">Open your ticket</a>
            </td>
        </tr>
    </table>
@endsection

@section('footer')
    You are receiving this because you opened a support ticket on {{ config('app.name') }}. To write back, open the ticket.
@endsection
