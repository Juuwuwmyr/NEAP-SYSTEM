<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class RegisteredUserController extends Controller
{
    /**
     * Display the registration view.
     */
    public function create(): Response
    {
        return Inertia::render('Auth/Register');
    }

    /**
     * Handle an incoming registration request.
     *
     * @throws ValidationException
     */
    public function store(Request $request): RedirectResponse
    {
        $request->merge([
            'name' => trim(preg_replace('/\s+/', ' ', (string) $request->input('name'))),
            'student_id_no' => strtoupper(trim((string) $request->input('student_id_no'))),
            'email' => strtolower(trim((string) $request->input('email'))),
        ]);

        $request->validate([
            'name' => [
                'required',
                'string',
                'min:3',
                'max:255',
                'unique:users,name',
            ],
            'student_id_no' => [
                'required',
                'string',
                'min:6',
                'max:20',
                'regex:/^[A-Z0-9-]+$/',
                'unique:users,student_id_no',
            ],
            'email' => 'required|string|lowercase|email|max:255|unique:'.User::class,
            'password' => ['required', 'confirmed', Rules\Password::defaults()],
        ], [
            'name.required' => 'Please enter your full name.',
            'name.min' => 'Please enter your complete full name.',
            'name.unique' => 'An account with this full name already exists. Each learner may only register once.',
            'student_id_no.required' => 'Please enter your Student ID or LRN.',
            'student_id_no.unique' => 'This Student ID / LRN is already registered. Each learner may only have one account.',
            'student_id_no.regex' => 'Use letters, numbers, or dashes only (e.g. 136401230001).',
            'student_id_no.min' => 'The Student ID / LRN must be at least 6 characters.',
            'student_id_no.max' => 'The Student ID / LRN may not be longer than 20 characters.',
            'email.unique' => 'This email address is already registered. Sign in instead or use a different email.',
        ]);

        $user = User::create([
            'name' => $request->name,
            'email' => $request->email,
            'student_id_no' => $request->student_id_no,
            'password' => Hash::make($request->password),
            'role' => 'student',
        ]);

        event(new Registered($user));

        Auth::login($user);

        ActivityLog::record(
            'auth.register',
            'auth',
            'Created a new student account.',
            $user,
            ['email' => $user->email, 'student_id_no' => $user->student_id_no]
        );

        return redirect()->route('dashboard');
    }
}
