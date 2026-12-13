<?php

namespace App\Support;

class DocumentRequirements
{
    /**
     * Requirements that students submit online through the camera module.
     */
    public const ONLINE = [
        'birth_certificate' => [
            'label' => 'PSA/LCR Birth Certificate',
            'short' => 'Birth Certificate',
            'description' => 'Copy of your PSA or Local Civil Registrar birth certificate.',
            'instructions' => [
                'Capture the complete certificate, including all four corners.',
                'Make sure your full name and birth information are readable.',
                'Avoid glare, shadows and cropped sections.',
            ],
            'match_fields' => ['full_name', 'birth_date', 'place_of_birth'],
        ],
        'residency_cert' => [
            'label' => 'Certificate of Residency',
            'short' => 'Residency',
            'description' => 'Recent certificate issued by the Punong Barangay.',
            'instructions' => [
                'Must be recently issued by the Punong Barangay.',
                'Your name, address, issuing barangay and issue date must be visible.',
                'Capture the complete certificate.',
            ],
            'match_fields' => ['full_name', 'barangay', 'municipality'],
        ],
        'enrollment_cert' => [
            'label' => 'Certificate of Enrollment',
            'short' => 'Enrollment',
            'description' => 'Proof that you are currently enrolled.',
            'instructions' => [
                'Must show your current enrollment information.',
                'Your name, school, course or grade level and academic period must be readable.',
                'Capture the complete certificate.',
            ],
            'match_fields' => ['full_name', 'school', 'course'],
        ],
        'good_moral' => [
            'label' => 'Certificate of Good Moral Character',
            'short' => 'Good Moral',
            'description' => 'Certificate issued by your school.',
            'instructions' => [
                'Must be issued by your school.',
                'Your name, school and issuing authority must be visible.',
                'Capture the complete certificate.',
            ],
            'match_fields' => ['full_name', 'school'],
        ],
        'transcript' => [
            'label' => 'Transcript of Records / Grades',
            'short' => 'Transcript',
            'description' => 'Recent academic records — required for existing beneficiaries only.',
            'instructions' => [
                'Use the most recent available academic records.',
                'Your name, school, academic period and grades must be readable.',
                'Capture every page you need to submit.',
            ],
            'match_fields' => ['full_name', 'school', 'academic_period'],
        ],
        'parent_id' => [
            'label' => "Parent's/Guardian's Government-Issued ID",
            'short' => 'Parent/Guardian ID',
            'description' => "Clear photo of your parent's or guardian's government-issued ID.",
            'instructions' => [
                'Use an unexpired government-issued ID (driver\'s license, UMID, voter\'s ID, passport, etc.).',
                'Make sure the full name, ID number, photo and expiry date are readable.',
                'Capture the complete front side of the ID.',
            ],
            'match_fields' => ['full_name', 'id_number'],
        ],
    ];

    /**
     * Requirements that stay physical and are collected at the NEAP Office.
     */
    public const PHYSICAL = [
        'application_form' => 'Accomplished Application Form (distributed by NEAP Staff)',
        'affidavit' => 'Affidavit of Undertaking (distributed by NEAP Staff)',
        'photo' => 'Passport-size ID picture (2x2, white background)',
    ];

    public static function isOnline(string $type): bool
    {
        return array_key_exists($type, self::ONLINE);
    }

    /**
     * Online types for an application. New applicants also capture the
     * parent/guardian ID; renewals add the transcript instead.
     *
     * @return list<string>
     */
    public static function onlineKeys(bool $renewal): array
    {
        $keys = ['birth_certificate', 'residency_cert', 'enrollment_cert', 'good_moral'];

        if ($renewal) {
            $keys[] = 'transcript';
        } else {
            $keys[] = 'parent_id';
        }

        return $keys;
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    public static function onlineFor(bool $renewal): array
    {
        return collect(self::onlineKeys($renewal))
            ->mapWithKeys(fn (string $key) => [$key => self::ONLINE[$key]])
            ->all();
    }

    public static function meta(string $type): ?array
    {
        return self::ONLINE[$type] ?? null;
    }

    public static function label(string $type): string
    {
        return self::ONLINE[$type]['label'] ?? self::PHYSICAL[$type] ?? $type;
    }
}
