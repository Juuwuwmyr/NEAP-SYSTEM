<?php

namespace Database\Seeders;

use App\Models\Announcement;
use App\Models\User;
use Illuminate\Database\Seeder;

class AnnouncementsSeeder extends Seeder
{
    public function run(): void
    {
        $adminId = User::where('role', 'admin')->value('id');

        $announcements = [
            [
                'title'        => 'AY 2026–2027 Application Period is now OPEN',
                'body'         => 'All eligible students of Naujan, Oriental Mindoro may now apply for the NEAP Scholarship. Deadline: December 31, 2026.',
                'category'     => 'important',
                'published_at' => '2026-12-01 08:00:00',
            ],
            [
                'title'        => 'Reminder: Submit Requirements in Person',
                'body'         => 'All applicants are reminded that document submission is strictly face-to-face at the NEAP Office, Municipal Hall, Santiago, Naujan. Office hours: Mon–Fri, 8:00 AM – 5:00 PM.',
                'category'     => 'reminder',
                'published_at' => '2026-11-20 08:00:00',
            ],
            [
                'title'        => 'NEAP Office Holiday Schedule',
                'body'         => 'The NEAP Office will be closed on December 25–26, 2026 and January 1, 2027. Please plan your document submissions accordingly.',
                'category'     => 'info',
                'published_at' => '2026-11-15 08:00:00',
            ],
        ];

        foreach ($announcements as $announcement) {
            Announcement::firstOrCreate(
                ['title' => $announcement['title']],
                $announcement + ['is_published' => true, 'created_by' => $adminId]
            );
        }
    }
}
