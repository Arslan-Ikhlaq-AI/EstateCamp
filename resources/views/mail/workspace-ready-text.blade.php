{{-- Plain text, so nothing is escaped: "&" must not turn into "&amp;". --}}
Thank you for registering, and welcome to {!! config('app.name') !!}!

Hello {!! $company->name !!},

Your company is registered and your workspace is ready to use.

COMPANY DETAILS
Company name: {!! $company->name !!}
Email: {!! $company->email !!}
@if ($company->phone)
Phone number: {!! $company->phone !!}
@endif
@if ($plan)

YOUR PLAN
Selected plan: {!! $plan['name'] !!} ({{ $plan['billing'] }})
Price: {{ $plan['price'] }}
Rooms, shops & apartments: {{ $plan['units'] }}
Starts on: {{ $plan['startsOn'] }}
@if ($plan['freeUntil'])
Your first month is free: {{ $plan['startsOn'] }} to {{ $plan['freeUntil'] }}
First payment: {{ $plan['firstPayment'] }}
@endif
Ends on: {{ $plan['endsOn'] }}
Your plan includes {{ $plan['endsOn'] }}. To keep signing in after that day, renew it before then by writing to {!! config('services.support.email') !!}.
@endif

SIGN-IN DETAILS
{{ trans_choice('{1} 1 user has been created|[2,*] :count users have been created', $users->count()) }}. Sign in at {!! $company->workspaceUrl() !!}
@foreach ($users as $person)

{{ $loop->iteration }}. {!! $person['name'] !!} ({!! $person['role'] !!})
   Username: {!! $person['email'] !!}
   {{ $person['isGenerated'] ? 'Temporary password' : 'Password' }}: {!! $person['password'] ?? 'Sent to their own email' !!}
@endforeach

@if ($passwords)
Keep this email private: anyone who has it can sign in as your team. Delete it once everyone has signed in and changed their password.

@endif
You are receiving this because {!! $company->email !!} was given as the company email for {!! $company->name !!}.
@if ($company->terms_accepted_at)
Terms of Service version {{ $company->terms_version }} accepted on {{ $company->terms_accepted_at->timezone($company->timezone)->format('j M Y, H:i') }} ({!! route('terms') !!}).
@endif
