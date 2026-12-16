<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    protected $primaryKey = 'key';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = ['key', 'value'];

    /**
     * Default values used when an admin has not configured a setting yet.
     */
    public const DEFAULTS = [
        'academic_year'       => '2026–2027',
        'semester'            => '1st Semester',
        'application_deadline' => '2026-12-31',
        'college_benefit'     => '2500',
        'shs_benefit'         => '2000',
        'office_hours'        => 'Mon–Fri, 8:00 AM – 5:00 PM',
        'reapplication_open'  => '0',
    ];

    public static function get(string $key, mixed $default = null): mixed
    {
        $fallback = $default ?? (self::DEFAULTS[$key] ?? null);

        return static::query()->whereKey($key)->value('value') ?? $fallback;
    }

    public static function put(string $key, mixed $value): void
    {
        static::query()->updateOrCreate(['key' => $key], ['value' => $value]);
    }

    /**
     * All settings merged with defaults, ready for the admin form.
     */
    public static function allWithDefaults(): array
    {
        $stored = static::query()->pluck('value', 'key')->all();

        return array_merge(self::DEFAULTS, $stored);
    }
}
