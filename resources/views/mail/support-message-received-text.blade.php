{{-- Plain text, so nothing is escaped: "&" must not turn into "&amp;". --}}
Support ticket {{ $ticket->number() }}: {!! $ticket->subject !!}

{!! $ticket->user->name !!} ({!! $ticket->user->email !!}){!! $ticket->company ? ", {$ticket->company->name}" : '' !!} wrote:

{!! $supportMessage->body !!}

About: {{ ucfirst($ticket->category) }}{!! $ticket->page ? " · Page: {$ticket->page}" : '' !!}{{ $files ? ' · '.trans_choice('{1} 1 file|[2,*] :count files', $files) : '' }}

Open the ticket: {!! route('admin.support-tickets.show', $ticket) !!}
