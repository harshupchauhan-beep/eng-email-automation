"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

type Estimate = {
  totalSelected: number;
  suppressed: number;
  invalid: number;
  estimatedEligible: number;
};

type TemplateItem = {
  id: string;
  name: string;
  currentVersion?: { subject?: string | null; htmlBody?: string | null } | null;
};

export default function NewCampaignPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [previewHtml, setPreviewHtml] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: "",
    fromName: "Example Organization",
    fromEmail: "",
    replyTo: "",
    subject: "",
    preheader: "",
    templateId: "",
  });

  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);
  const selectedTemplate = templates.find((t) => t.id === form.templateId);
  const canSend =
    Boolean(form.subject.trim()) &&
    Boolean(form.templateId) &&
    Boolean(form.fromEmail) &&
    (estimate?.estimatedEligible ?? 0) > 0 &&
    !submitting;

  useEffect(() => {
    void Promise.all([fetch("/api/templates"), fetch("/api/settings")]).then(async ([t, st]) => {
      const templatesJson = await t.json();
      const settingsJson = await st.json();
      const items = (templatesJson.items ?? []) as TemplateItem[];
      setTemplates(items);
      setForm((f) => ({
        ...f,
        fromEmail: settingsJson.env?.fromAddress ?? f.fromEmail,
        fromName: settingsJson.env?.fromName ?? f.fromName,
        replyTo: settingsJson.env?.fromAddress ?? f.replyTo,
        templateId: f.templateId || items[0]?.id || "",
        subject: f.subject || items[0]?.currentVersion?.subject || "",
      }));
    });
  }, []);

  useEffect(() => {
    void fetch("/api/campaigns/audience", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        audienceType: "ALL",
        audienceConfig: {},
      }),
    })
      .then((r) => r.json())
      .then((d) => setEstimate(d.estimate ?? null))
      .catch(() => setEstimate(null));
  }, []);

  useEffect(() => {
    const html = selectedTemplate?.currentVersion?.htmlBody;
    setPreviewHtml(html ?? "");
    if (!form.subject && selectedTemplate?.currentVersion?.subject) {
      setForm((f) => ({ ...f, subject: selectedTemplate.currentVersion?.subject ?? f.subject }));
    }
  }, [form.templateId, selectedTemplate, form.subject]);

  async function sendCampaign() {
    if (!form.subject.trim()) {
      toast.error("Subject is required");
      return;
    }
    if (!form.templateId) {
      toast.error("Choose a template");
      return;
    }
    if (!estimate || estimate.estimatedEligible < 1) {
      toast.error("No eligible contacts to send to. Import contacts first.");
      return;
    }

    setSubmitting(true);
    const name = form.name.trim() || form.subject.trim();
    const created = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        fromName: form.fromName,
        fromEmail: form.fromEmail,
        replyTo: form.replyTo || undefined,
        subject: form.subject.trim(),
        preheader: form.preheader || undefined,
        templateId: form.templateId,
        audienceType: "ALL",
        sendNow: true,
      }),
    }).then((r) => r.json());

    if (!created.campaign) {
      toast.error(created.error ?? "Could not create campaign");
      setSubmitting(false);
      return;
    }

    const sent = await fetch(`/api/campaigns/${created.campaign.id}/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: true, idempotencyKey }),
    });

    if (!sent.ok) {
      const body = await sent.json().catch(() => ({}));
      toast.error(body.error ?? "Send failed");
      setSubmitting(false);
      return;
    }

    toast.success("Campaign queued — worker is sending");
    router.push(`/campaigns/${created.campaign.id}`);
  }

  return (
    <div>
      <PageHeader
        title="Send campaign"
        description="Pick a template, set the subject, and send to all eligible contacts."
      />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Load mail &amp; send</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label>Email template</Label>
              <Select
                value={form.templateId}
                onValueChange={(templateId) => {
                  const t = templates.find((item) => item.id === templateId);
                  setForm((f) => ({
                    ...f,
                    templateId,
                    subject: f.subject || t?.currentVersion?.subject || "",
                  }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose a template" />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templates.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No templates yet. Create one under Templates first.
                </p>
              ) : null}
            </div>

            <div className="space-y-1">
              <Label>Subject</Label>
              <Input
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Email subject line"
                required
              />
            </div>

            <div className="space-y-1">
              <Label>Campaign name (optional)</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Defaults to the subject"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>From name</Label>
                <Input
                  value={form.fromName}
                  onChange={(e) => setForm({ ...form, fromName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>From email</Label>
                <Input
                  value={form.fromEmail}
                  onChange={(e) => setForm({ ...form, fromEmail: e.target.value })}
                />
              </div>
            </div>

            <Alert>
              <AlertTitle>
                {estimate
                  ? `Will queue about ${estimate.estimatedEligible.toLocaleString()} emails`
                  : "Counting eligible contacts…"}
              </AlertTitle>
              <AlertDescription>
                Audience: all eligible contacts
                {estimate
                  ? ` · ${estimate.suppressed.toLocaleString()} suppressed · ${estimate.invalid.toLocaleString()} invalid`
                  : ""}
                . Sender: {form.fromName} &lt;{form.fromEmail || "…"}&gt;
              </AlertDescription>
            </Alert>

            <Button className="w-full" disabled={!canSend} onClick={() => void sendCampaign()}>
              {submitting ? "Sending…" : "Send campaign"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mail preview</CardTitle>
          </CardHeader>
          <CardContent>
            {previewHtml ? (
              <iframe
                title="preview"
                className="h-[28rem] w-full rounded-md border bg-white"
                srcDoc={previewHtml}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Select a template to preview the mail body.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
