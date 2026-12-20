import LandBankAccountsManager from '@/components/LandBankAccountsManager';
import StaffLayout from '@/layouts/StaffLayout';
import PageSkeleton from '@/components/PageSkeleton';
import { useStaffCapabilities } from './useCapabilities';

export default function StaffLandBankAccounts() {
    const { can, loading, error } = useStaffCapabilities();

    if (loading) {
        return (
            <StaffLayout title="LandBank Accounts" subtitle="Review student LandBank screenshots and record account details.">
                <PageSkeleton rows={5} />
            </StaffLayout>
        );
    }

    return (
        <>
            {error && (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                    Your review permissions could not be loaded. You can view submitted screenshots, but recording an account
                    review may be unavailable. Refresh the page to try again.
                </div>
            )}
            <LandBankAccountsManager portal="staff" canReview={can('document.verify')} />
        </>
    );
}
