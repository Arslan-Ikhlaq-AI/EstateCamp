<?php

namespace App\Models;

use App\Models\Concerns\KeepsSafeHtml;
use Database\Factories\QuotationTypeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A kind of quotation a company sends, such as a lease offer to a landlord
 * or a room quote to a company, with its template: the HTML page every
 * quotation of that kind starts from. `{{client_name}}` in the template's
 * text is a blank filled in for each quotation. A quotation copies the
 * template when it is written, so changing or deleting a type leaves the
 * quotations already made from it as they are.
 */
#[Fillable(['name', 'description', 'template_html'])]
class QuotationType extends Model
{
    /** @use HasFactory<QuotationTypeFactory> */
    use HasFactory, KeepsSafeHtml, SoftDeletes;

    /**
     * The longest a template or a quotation's page may be, in characters:
     * room for a logo or two written into the page, and well under what a
     * form may post.
     */
    public const MAX_HTML_LENGTH = 5_000_000;

    /**
     * The template, kept without anything that could run.
     *
     * @return Attribute<string, string>
     */
    protected function templateHtml(): Attribute
    {
        return Attribute::make(set: fn (string $html): string => self::safeHtml($html));
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * Who added it.
     *
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * The quotations written from it.
     *
     * @return HasMany<Quotation, $this>
     */
    public function quotations(): HasMany
    {
        return $this->hasMany(Quotation::class);
    }
}
