<?php

namespace App\Models\Concerns;

use DOMAttr;
use DOMDocument;
use DOMElement;
use DOMNode;

/**
 * A model that keeps a whole HTML page written by its company, such as a
 * quotation's template. The page is only ever shown inside a frame where
 * nothing in it can run, and the browser cleans it before sending it; this
 * is the server's own check, so a page saved some other way holds no
 * script either. A page with nothing unsafe in it is kept exactly as
 * written, so it goes on looking as its company made it.
 */
trait KeepsSafeHtml
{
    /**
     * `$html` without anything that could run or reach outside the page:
     * scripts, frames, plug-ins, `on…` handlers and `javascript:` links.
     */
    public static function safeHtml(string $html): string
    {
        if (trim($html) === '') {
            return '';
        }

        $document = new DOMDocument('1.0', 'UTF-8');
        $previous = libxml_use_internal_errors(true);
        // The parser reads the page as Latin-1 unless its first line says otherwise.
        $isRead = $document->loadHTML('<?xml encoding="UTF-8">'.$html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_PARSEHUGE);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        if (! $isRead || $document->documentElement === null) {
            return '<!DOCTYPE html><html><body><pre>'.e($html).'</pre></body></html>';
        }

        $unsafe = self::unsafeNodes($document->documentElement);

        if ($unsafe === []) {
            return $html;
        }

        foreach ($unsafe as $node) {
            if ($node instanceof DOMAttr) {
                $node->ownerElement?->removeAttributeNode($node);
            } else {
                $node->parentNode?->removeChild($node);
            }
        }

        return "<!DOCTYPE html>\n".$document->saveHTML($document->documentElement);
    }

    /**
     * The elements and attributes under `$element` that must not be kept.
     *
     * @return list<DOMNode>
     */
    private static function unsafeNodes(DOMElement $element): array
    {
        $name = strtolower($element->nodeName);
        $isForbidden = in_array($name, ['script', 'noscript', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base'], true)
            || ($name === 'meta' && $element->hasAttribute('http-equiv'))
            || ($name === 'link' && ! str_contains(strtolower($element->getAttribute('rel')), 'stylesheet'));

        if ($isForbidden) {
            return [$element];
        }

        $unsafe = [];

        foreach ($element->attributes as $attribute) {
            $attributeName = strtolower($attribute->nodeName);
            // Browsers ignore spaces and control characters inside a link's scheme, so they are dropped before looking at it.
            $link = strtolower((string) preg_replace('/[\s\x00-\x1f]+/', '', $attribute->value));
            $isUnsafeLink = in_array($attributeName, ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background', 'data'], true)
                && preg_match('/^(javascript|vbscript|data:text\/html)/', $link) === 1;

            if (str_starts_with($attributeName, 'on') || $attributeName === 'srcdoc' || $isUnsafeLink) {
                $unsafe[] = $attribute;
            }
        }

        foreach ($element->childNodes as $child) {
            if ($child instanceof DOMElement) {
                array_push($unsafe, ...self::unsafeNodes($child));
            }
        }

        return $unsafe;
    }
}
