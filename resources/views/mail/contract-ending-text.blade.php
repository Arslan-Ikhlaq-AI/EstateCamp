{{-- Plain text, so nothing is escaped: "&" must not turn into "&amp;". --}}
{!! $company->name !!}

Dear {!! $contract['client'] ?: 'client' !!},

Your contract {!! $contract['number'] !!} with {!! $company->name !!} ends on {!! $contract['end'] !!}.

Property: {!! implode(', ', $contract['properties']) !!}
Rented: {!! implode('; ', $contract['units']) !!}
Start date: {!! $contract['start'] !!}
End date: {!! $contract['end'] !!}
Monthly rent: {!! $contract['monthly_rent'] !!}{!! $contract['before_vat'] ? ' + VAT' : '' !!}

What would you like to do? You will be asked to confirm on the next page.

Continue contract: {!! $continueUrl !!}

Terminate contract: {!! $terminateUrl !!}

Questions? Contact {!! collect([$company->name, $company->phone, $company->email])->filter()->implode(', ') !!}
