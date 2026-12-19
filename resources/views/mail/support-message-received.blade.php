@extends('mail.layout')

@section('title', $ticket->subject)

@section('preheader', "{$ticket->user->name} wrote about: {$ticket->subject}")

@section('eyebrow', "Support ticket {$ticket->number()}")

@section('headline', $ticket->subject)

@section('content')
    <p style="margin: 0 0 18px;">
        <strong>{{ $ticket->user->name }}</strong> ({{ $ticket->user->email }}){{ $ticket->company ? ", {$ticket->company->name}" : '' }} wrote:
    </p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <td class="ec-copy" style="padding: 18px 20px; background-color: #f6f8fc; border: 1px solid #e7ebf3; border-radius: 14px; font-size: 15px; line-height: 1.6; white-space: pre-line;">{{ $supportMessage->body }}</td>
        </tr>
    </table>

    <p style="margin: 16px 0 0; font-size: 14px; color: #5b6482;">
        About: {{ ucfirst($ticket->category) }}{{ $ticket->page ? " · Page: {$ticket->page}" : '' }}{{ $files ? ' · '.trans_choice('{1} 1 file|[2,*] :count files', $files) : '' }}
    </p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top: 24px;">
        <tr>
            <td style="border-radius: 12px; background-color: #1e40af;">
                <a href="{{ route('admin.support-tickets.show', $ticket) }}" style="display: inline-block; padding: 13px 26px; font-size: 15px; font-weight: 700; color: #ffffff; text-decoration: none;">Open the ticket</a>
            </td>
        </tr>
    </table>
@endsection

@section('footer')
    Answer from the ticket, so the customer sees it in the app too. Replying to this email writes to {{ $ticket->user->email }} only.
@endsection
