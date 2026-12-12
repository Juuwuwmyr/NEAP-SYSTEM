<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Private document storage
    |--------------------------------------------------------------------------
    | Every captured document is stored on the `documents` disk (Cloudflare R2
    | when configured). Files are never exposed publicly; previews go through
    | authorized controller routes only.
    */
    'disk' => env('DOCUMENTS_DISK', 'documents'),

    // Maximum accepted capture size in kilobytes.
    'max_kb' => (int) env('DOCUMENTS_MAX_KB', 8192),

    // Minimum pixel dimensions for a readable document photo.
    'min_width' => (int) env('DOCUMENTS_MIN_WIDTH', 800),
    'min_height' => (int) env('DOCUMENTS_MIN_HEIGHT', 600),

    // A capture session must be submitted within this many minutes.
    'capture_session_minutes' => (int) env('DOCUMENTS_SESSION_MINUTES', 30),

    /*
    |--------------------------------------------------------------------------
    | Optional external services
    |--------------------------------------------------------------------------
    | OCR and AI manipulation detection are only used when an operator has
    | configured a provider AND the provider is actually reachable. Otherwise
    | the system records `unavailable` instead of inventing a result.
    */
    'ocr' => [
        'enabled' => (bool) env('DOCUMENTS_OCR_ENABLED', false),
        'endpoint' => env('DOCUMENTS_OCR_ENDPOINT'),
        'api_key' => env('DOCUMENTS_OCR_API_KEY'),
    ],

    'ai_assessment' => [
        'enabled' => (bool) env('DOCUMENTS_AI_ENABLED', false),
        'endpoint' => env('DOCUMENTS_AI_ENDPOINT'),
        'api_key' => env('DOCUMENTS_AI_API_KEY'),
        'provider' => env('DOCUMENTS_AI_PROVIDER'),
    ],

    // Temporary signed URL lifetime (minutes) when a disk supports it.
    'preview_url_minutes' => (int) env('DOCUMENTS_PREVIEW_MINUTES', 10),
];
