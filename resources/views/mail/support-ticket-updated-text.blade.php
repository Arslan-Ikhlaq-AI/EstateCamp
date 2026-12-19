{{-- Plain text, so nothing is escaped: "&" must not turn into "&amp;". --}}
Support ticket {{ $ticket->number() }}: {!! $ticket->subject !!}

Hi {!! $ticket->user->name !!},

@if ($answer)
This is our answer:

{!! $answer->body !!}
@else
Thank you for writing to us. Our team will answer you on the ticket and by email.
@endif

Open your ticket: {!! route('support.show', $ticket) !!}
