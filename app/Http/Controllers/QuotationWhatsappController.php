<?php

namespace App\Http\Controllers;

use App\Http\Requests\WhatsappAccountRequest;
use App\Models\WhatsappAccount;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Connecting a company's own WhatsApp number, through Meta's WhatsApp
 * Cloud API, so its quotations are sent into the customer's chat by
 * themselves. Without a connected number, sending by WhatsApp opens the
 * chat with a link for the user to send.
 */
class QuotationWhatsappController extends Controller
{
    /**
     * The page showing whether a number is connected, and the form to connect one.
     */
    public function edit(Request $request): Response
    {
        $account = $this->currentCompany($request)->whatsappAccount;

        return Inertia::render('Quotations/Whatsapp', [
            // The access token never leaves the server; the page only learns that one is saved.
            'account' => $account ? [
                ...$account->only(['phone_number_id', 'business_account_id', 'template_name', 'template_language', 'display_phone_number', 'verified_name']),
                'variableCount' => count($account->template_variables),
                'verifiedAt' => $account->verified_at?->toIso8601String(),
            ] : null,
            'maxVariables' => WhatsappAccount::MAX_VARIABLES,
        ]);
    }

    /**
     * Connect the number, or change its details, once Meta confirms the
     * number, the token and the template.
     *
     * @throws ValidationException When Meta refuses them.
     */
    public function update(WhatsappAccountRequest $request): RedirectResponse
    {
        $company = $this->currentCompany($request);
        $account = $company->whatsappAccount ?? $company->whatsappAccount()->make();

        $account->fill([
            ...$request->safe()->except('access_token'),
            ...($request->validated('access_token') !== null ? ['access_token' => $request->validated('access_token')] : []),
        ]);
        $account->verify();
        $account->save();

        return to_route('quotation-whatsapp.edit')->with('success', "WhatsApp is connected: quotations are now sent from {$account->display_phone_number}.");
    }

    /**
     * Disconnect the number. Sending by WhatsApp goes back to opening the chat with a link.
     */
    public function destroy(Request $request): RedirectResponse
    {
        $this->currentCompany($request)->whatsappAccount?->delete();

        return to_route('quotation-whatsapp.edit')->with('success', 'WhatsApp was disconnected. Sending by WhatsApp opens the chat with the PDF’s link again.');
    }
}
