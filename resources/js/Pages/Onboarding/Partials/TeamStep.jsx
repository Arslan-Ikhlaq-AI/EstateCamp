import { Button } from '@/components/ui/button';
import { InputGroupAddon, InputGroupButton } from '@/components/ui/input-group';
import { getInitials } from '@/lib/format';
import { generatePassword } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import {
    BriefcaseBusinessIcon,
    CrownIcon,
    MapIcon,
    MailIcon,
    ShieldCheckIcon,
    TentIcon,
    Trash2Icon,
    UserPlusIcon,
    UserRoundIcon,
    UsersRoundIcon,
} from 'lucide-react';
import { FieldSection, IconField, IconSelect, PasswordField } from './OnboardingFields';

export const ROLE_ICONS = { super_admin: CrownIcon, office_admin: BriefcaseBusinessIcon, area_manager: MapIcon, camp_boss: TentIcon };

/**
 * A person's initials on a gradient disc: gold for the super admin, brand blue for everyone else.
 */
export function PersonAvatar({ name, isOwner = false, className }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-sm font-bold text-white shadow-sm ring-2 ring-white',
                isOwner ? 'from-gold to-[#d68a00]' : 'from-brand-cyan to-brand-blue',
                className,
            )}
        >
            {name.trim() ? getInitials(name) : <UserRoundIcon className="size-4.5" />}
        </span>
    );
}

/**
 * Step 3: the super admin first, then any staff members with their role.
 * Staff can be added once the super admin's details are filled in.
 */
export default function TeamStep({ form, bind, roles, maxTeam, plan, onAddMember, onRemoveMember }) {
    const { team } = form.data;
    const roleItems = roles.map((role) => ({ value: role.value, label: role.name }));
    const adminEmail = bind('admin_email');
    const confirmation = bind('admin_password_confirmation');
    const companyEmail = form.data.email.trim().toLowerCase();
    const isAdminReady =
        ['admin_name', 'admin_email', 'admin_password'].every((name) => form.data[name].trim() !== '' && !form.errors[name]) &&
        form.data.admin_password === form.data.admin_password_confirmation;

    // A generated password fills both boxes, so it never needs typing twice.
    const generateAdminPassword = () => {
        const password = generatePassword();

        form.setData((values) => ({ ...values, admin_password: password, admin_password_confirmation: password }));
        form.validate({ only: ['admin_password', 'admin_password_confirmation'] });
    };

    const fillCompanyEmail = () => {
        form.setData('admin_email', companyEmail);
        form.validate('admin_email');
    };

    return (
        <div className="flex flex-col gap-5">
            <FieldSection
                icon={CrownIcon}
                title="Super admin"
                description="Usually you. Has full access."
                tone="amber"
            >
                <div className="grid gap-5 sm:grid-cols-2">
                    <IconField {...bind('admin_name')} label="Full name" icon={UserRoundIcon} autoComplete="name" placeholder="Alex Morgan" />
                    <IconField
                        {...adminEmail}
                        label="Email"
                        icon={MailIcon}
                        type="email"
                        inputMode="email"
                        autoComplete="username"
                        placeholder="alex@company.com"
                        trailing={
                            adminEmail.value === '' && companyEmail ? (
                                <InputGroupAddon align="inline-end" className="pe-1.5">
                                    <InputGroupButton size="xs" className="font-semibold text-brand-ink" onClick={fillCompanyEmail}>
                                        Use company email
                                    </InputGroupButton>
                                </InputGroupAddon>
                            ) : undefined
                        }
                    />
                    <PasswordField {...bind('admin_password')} label="Password" placeholder="At least 8 characters" onGenerate={generateAdminPassword} showStrength />
                    <PasswordField
                        {...confirmation}
                        valid={confirmation.valid && confirmation.value === form.data.admin_password}
                        label="Confirm password"
                        placeholder="Type it again"
                    />
                </div>
            </FieldSection>

            <FieldSection icon={UsersRoundIcon} title="Staff members" description={plan.users !== null && maxTeam === plan.users - 1 ? `Optional. Up to ${maxTeam} on the ${plan.name} plan.` : `Optional. Up to ${maxTeam} now, more later.`} tone="violet">
                {team.length > 0 && (
                    <ol className="flex flex-col divide-y">
                        {team.map((member, index) => (
                            <li
                                key={member.key}
                                className="group/member relative flex flex-col gap-4 py-5 first:pt-1 last:pb-1 motion-safe:animate-enter"
                            >
                                <div className="flex items-center gap-3">
                                    <PersonAvatar name={member.name} className="size-9 text-xs" />
                                    <span className="flex-1 truncate text-sm font-bold text-foreground">{member.name.trim() || `Staff member ${index + 1}`}</span>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                        onClick={() => onRemoveMember(index)}
                                        aria-label={`Remove ${member.name.trim() || `staff member ${index + 1}`}`}
                                    >
                                        <Trash2Icon />
                                    </Button>
                                </div>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <IconField {...bind(`team.${index}.name`)} label="Name" icon={UserRoundIcon} autoComplete="off" placeholder="Jordan Lee" />
                                    <IconField {...bind(`team.${index}.email`)} label="Email" icon={MailIcon} type="email" inputMode="email" autoComplete="off" placeholder="jordan@company.com" />
                                    <IconSelect {...bind(`team.${index}.role`)} label="Role" icon={ROLE_ICONS[member.role] ?? ShieldCheckIcon} items={roleItems} description={roles.find((role) => role.value === member.role)?.description} />
                                    <PasswordField
                                        {...bind(`team.${index}.password`)}
                                        label="Password"
                                        optional
                                        autoComplete="off"
                                        placeholder="Leave blank"
                                        onGenerate={() => bind(`team.${index}.password`).onChange(generatePassword())}
                                        description={member.password ? 'Sent to them in their welcome email.' : 'We create one and email it to them.'}
                                    />
                                </div>
                            </li>
                        ))}
                    </ol>
                )}

                {team.length < maxTeam && (
                    <Button type="button" variant="outline" className="h-12 rounded-xl border-[1.5px] border-dashed border-brand-blue/35 bg-blue-50/50 text-brand-royal" onClick={onAddMember} disabled={!isAdminReady}>
                        <UserPlusIcon data-icon="inline-start" /> {team.length === 0 ? 'Add a staff member' : 'Add another staff member'}
                    </Button>
                )}
                {!isAdminReady && <p className="text-center text-[0.8125rem] text-slate-600">Fill in the super admin first.</p>}
                {form.errors.team && <p className="text-sm text-destructive">{form.errors.team}</p>}
            </FieldSection>
        </div>
    );
}
