export default function Checkbox({ className = '', ...props }) {
    return (
        <input
            {...props}
            type="checkbox"
            className={
                'rounded border-slate-300 text-[#0E254B] shadow-sm focus:ring-[#0E254B] ' +
                className
            }
        />
    );
}
