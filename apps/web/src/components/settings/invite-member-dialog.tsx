"use client";

import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailPlusIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { inviteMemberSchema, type InviteMemberValues } from "@/lib/schemas";
import { INVITABLE_ROLES, roleDescription } from "./team-roles";

export function InviteMemberDialog() {
  const [open, setOpen] = React.useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserPlusIcon data-icon="inline-start" aria-hidden />
          Invite member
        </Button>
      </DialogTrigger>
      {open ? <InviteMemberForm onDone={() => setOpen(false)} /> : null}
    </Dialog>
  );
}

function InviteMemberForm({ onDone }: { onDone: () => void }) {
  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors },
  } = useForm<InviteMemberValues>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", role: "Member" },
  });
  const selectedRole = watch("role");

  const onSubmit = (values: InviteMemberValues) => {
    toast.info("Invitation was not sent", {
      description: `The invite form validated locally for ${values.email} as ${values.role}. Demo mode has no backend to deliver invitations.`,
    });
    onDone();
  };

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Invite a team member</DialogTitle>
        <DialogDescription>
          They receive an email invitation and appear here as pending until they accept. Roles can be changed later.
        </DialogDescription>
      </DialogHeader>
      <form id="invite-member-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <FieldGroup>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="invite-email">Work email</FieldLabel>
            <Input
              id="invite-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="name@company.com"
              aria-invalid={!!errors.email}
              {...register("email")}
            />
            <FieldError errors={[errors.email]} />
          </Field>
          <Field data-invalid={!!errors.role}>
            <FieldLabel htmlFor="invite-role">Role</FieldLabel>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="invite-role" className="w-full" aria-invalid={!!errors.role}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {INVITABLE_ROLES.map((role) => (
                        <SelectItem key={role} value={role}>
                          {role}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            />
            <FieldDescription>{roleDescription(selectedRole)}</FieldDescription>
            <FieldError errors={[errors.role]} />
          </Field>
        </FieldGroup>
      </form>
      <DialogFooter>
        <Button variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" form="invite-member-form">
          <MailPlusIcon data-icon="inline-start" aria-hidden />
          Send invitation
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
