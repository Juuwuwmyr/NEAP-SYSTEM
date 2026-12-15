<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class ActivityLog extends Model
{
    /**
     * Audit categories and their human readable labels.
     */
    public const CATEGORIES = [
        'auth'          => 'Authentication',
        'application'   => 'Applications',
        'documents'     => 'Documents',
        'service'       => 'Service Obligations',
        'releases'      => 'Releases',
        'accounts'      => 'User Accounts',
        'announcements' => 'Announcements',
        'settings'      => 'Settings',
        'messaging'     => 'Messaging',
    ];

    protected $fillable = [
        'user_id',
        'user_name',
        'user_role',
        'action',
        'category',
        'description',
        'subject_type',
        'subject_id',
        'properties',
        'ip_address',
        'user_agent',
    ];

    protected function casts(): array
    {
        return [
            'properties' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Record an auditable action. The actor is snapshotted so the entry
     * survives account renames or deletions.
     */
    public static function record(
        string $action,
        string $category,
        string $description,
        ?Model $subject = null,
        array $properties = [],
        ?User $actor = null
    ): self {
        $actor ??= auth()->user();
        $request = app()->runningInConsole() ? null : request();

        return static::create([
            'user_id'      => $actor?->getKey(),
            'user_name'    => $actor?->name,
            'user_role'    => $actor?->role,
            'action'       => $action,
            'category'     => $category,
            'description'  => Str::limit($description, 495),
            'subject_type' => $subject ? Str::snake(class_basename($subject)) : null,
            'subject_id'   => $subject?->getKey(),
            'properties'   => $properties ?: null,
            'ip_address'   => $request?->ip(),
            'user_agent'   => $request ? Str::limit((string) $request->userAgent(), 250) : null,
        ]);
    }
}
