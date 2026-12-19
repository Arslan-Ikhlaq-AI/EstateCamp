{{--
    A quotation emailed to a company's own customer: the quotation and
    nothing else. Its pages follow one another as pictures, exactly as the
    company edited its template, with no heading, greeting, number or frame
    added around it. Under the last page come the button and the link that
    open the PDF, which is also attached. Tables and inline styles keep it
    intact in Gmail, Outlook and Apple Mail.
--}}
<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>{{ $send->name }}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; -webkit-text-size-adjust: 100%;">
    <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">{{ $send->name }}</div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff;">
        <tr>
            <td align="center" style="padding: 0;">
                <table role="presentation" width="794" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 794px;">
                    @foreach ($pages as $page)
                        <tr>
                            <td style="padding: 0; font-size: 0; line-height: 0;">
                                <img src="{{ $message->embedData($page['data'], $page['name'], 'image/jpeg') }}" width="794" alt="{{ $send->name }}" style="display: block; width: 100%; max-width: 794px; height: auto; border: 0;">
                            </td>
                        </tr>
                    @endforeach

                    <tr>
                        <td style="padding: 22px 16px 30px; font-family: 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 13px; line-height: 1.6; color: #6b7280;">
                            @if ($pages !== [] && $send->pages > count($pages))
                                <p style="margin: 0 0 16px;">The first {{ count($pages) }} of {{ $send->pages }} pages are shown here. The whole quotation is in the PDF.</p>
                            @endif

                            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                    <td style="border-radius: 999px; background-color: #1e40af;">
                                        <a href="{{ $link }}" style="display: inline-block; padding: 12px 26px; font-size: 15px; font-weight: 700; color: #ffffff; text-decoration: none;">Open as PDF</a>
                                    </td>
                                </tr>
                            </table>

                            <p style="margin: 14px 0 0; word-break: break-all;"><a href="{{ $link }}" style="color: #1e40af;">{{ $link }}</a></p>
                            <p style="margin: 6px 0 0;">The PDF is also attached to this email.</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
