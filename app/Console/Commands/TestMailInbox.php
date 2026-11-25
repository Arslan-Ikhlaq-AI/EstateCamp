<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * A test SMTP server for development: it accepts the app's mail on this
 * machine only, checks the login in .env, and keeps each email as a page to
 * open in the browser. Nothing is passed on to a real inbox.
 */
#[Signature('mail:inbox')]
#[Description('Run a local test SMTP server that catches every email the app sends')]
class TestMailInbox extends Command
{
    /**
     * Seconds a connection may stay silent before the next one is served.
     */
    private const IDLE_SECONDS = 15;

    public function handle(): int
    {
        if (! app()->environment('local')) {
            $this->error('The test inbox only runs on a local machine.');

            return self::FAILURE;
        }

        $port = (int) config('mail.mailers.smtp.port');
        $server = @stream_socket_server("tcp://127.0.0.1:{$port}", $code, $message);

        if (! $server) {
            $this->error("Could not listen on port {$port}: {$message}");

            return self::FAILURE;
        }

        $this->info("Test inbox listening on 127.0.0.1:{$port}. Emails are kept in ".Storage::disk('local')->path('test-mail'));

        while (true) {
            if ($client = @stream_socket_accept($server, 3600)) {
                stream_set_timeout($client, self::IDLE_SECONDS);
                $this->converse($client);
                fclose($client);
            }
        }
    }

    /**
     * Speak SMTP with one client until it leaves.
     *
     * @param  resource  $client
     */
    private function converse($client): void
    {
        $say = fn (string $line) => fwrite($client, "{$line}\r\n");
        $isSignedIn = blank(config('mail.mailers.smtp.username'));
        $recipients = [];

        $say('220 EstateCamp test inbox');

        while (($line = fgets($client)) !== false) {
            $line = rtrim($line, "\r\n");
            $verb = Str::upper(Str::before($line, ' '));

            if ($verb === 'QUIT') {
                $say('221 Bye');

                return;
            }

            if ($verb === 'EHLO' || $verb === 'HELO') {
                $say('250-127.0.0.1');
                $say('250 AUTH LOGIN PLAIN');
            } elseif ($verb === 'AUTH') {
                $isSignedIn = $this->authenticate($client, $line);
                $say($isSignedIn ? '235 Signed in' : '535 Wrong username or password');
            } elseif (in_array($verb, ['MAIL', 'RCPT', 'DATA'], true) && ! $isSignedIn) {
                $say('530 Sign in first');
            } elseif ($verb === 'RCPT') {
                $recipients[] = Str::between($line, '<', '>');
                $say('250 OK');
            } elseif ($verb === 'DATA') {
                $say('354 Go ahead');
                $this->keep($this->readMessage($client), $recipients);
                $recipients = [];
                $say('250 Kept');
            } elseif (in_array($verb, ['MAIL', 'RSET', 'NOOP'], true)) {
                $recipients = [];
                $say('250 OK');
            } else {
                $say('502 Not supported');
            }
        }
    }

    /**
     * @param  resource  $client
     */
    private function authenticate($client, string $line): bool
    {
        $ask = function (string $prompt) use ($client): string {
            fwrite($client, '334 '.base64_encode($prompt)."\r\n");

            return (string) base64_decode(trim((string) fgets($client)));
        };

        if (Str::startsWith(Str::upper($line), 'AUTH PLAIN')) {
            [, $username, $password] = array_pad(explode("\0", (string) base64_decode(Str::afterLast($line, ' '))), 3, '');
        } else {
            $username = $ask('Username:');
            $password = $ask('Password:');
        }

        return hash_equals((string) config('mail.mailers.smtp.username'), $username)
            && hash_equals((string) config('mail.mailers.smtp.password'), $password);
    }

    /**
     * @param  resource  $client
     */
    private function readMessage($client): string
    {
        $message = '';

        while (($line = fgets($client)) !== false && rtrim($line, "\r\n") !== '.') {
            $message .= Str::startsWith($line, '..') ? substr($line, 1) : $line;
        }

        return $message;
    }

    /**
     * Keep the email's page and say where it is.
     *
     * @param  list<string>  $recipients
     */
    private function keep(string $message, array $recipients): void
    {
        $headers = iconv_mime_decode_headers(Str::before($message, "\r\n\r\n"), ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8') ?: [];
        $subject = (string) ($headers['Subject'] ?? 'No subject');
        $to = implode(', ', $recipients);
        $path = 'test-mail/'.now()->format('Y-m-d-His-u').'-'.Str::slug(Str::before($to, '@')).'-'.Str::limit(Str::slug($subject), 50, '').'.html';

        Storage::disk('local')->put($path, $this->html($message));

        $this->line('');
        $this->info($subject);
        $this->line("  To:   {$to}");
        $this->line('  Open: file://'.str_replace(' ', '%20', Storage::disk('local')->path($path)));
    }

    /**
     * The email's page, or its plain text when it has none.
     */
    private function html(string $message): string
    {
        if (! preg_match('/Content-Type: text\/html[^\r\n]*(?:\r\n[^\r\n]+)*?\r\n\r\n(.*?)(?=\r\n--|\z)/is', $message, $part)) {
            return '<pre>'.e($message).'</pre>';
        }

        $head = Str::before($part[0], "\r\n\r\n");

        return match (true) {
            Str::contains($head, 'quoted-printable', true) => quoted_printable_decode($part[1]),
            Str::contains($head, 'base64', true) => (string) base64_decode($part[1]),
            default => $part[1],
        };
    }
}
