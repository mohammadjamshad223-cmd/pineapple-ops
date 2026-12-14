"use client";
import { VStack } from "@astryxdesign/core/VStack";
import { Text, Heading } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Figure } from "@/components/figure";
import { dayLabel } from "@/lib/format";
import { FlagCard, type Flag } from "../report/report-view";

export function FlagsView({ flags }: { flags: (Flag & { business_date: string })[] }) {
  const days = [...new Set(flags.map((f) => f.business_date))];
  return (
    <VStack gap={6} className="fade-up">
      <VStack gap={0.5}>
        <Text type="supporting">Owner</Text>
        <Heading level={1}>Open flags</Heading>
      </VStack>
      {flags.length === 0 ? (
        <Card variant="muted">
          <EmptyState
            icon={<Figure name="Vault" label="Locked vault" size={150} />}
            title="You're all caught up"
            description="New flags appear here when the system spots something worth checking."
            actions={<Button label="Tonight's report" variant="primary" href="/admin/report" />}
          />
        </Card>
      ) : (
        days.map((d) => (
          <VStack key={d} gap={2}>
            <Button label={dayLabel(d)} variant="ghost" size="sm" href={`/admin/report?date=${d}`} />
            {flags
              .filter((f) => f.business_date === d)
              .map((f) => (
                <FlagCard key={f.id} flag={f} />
              ))}
          </VStack>
        ))
      )}
    </VStack>
  );
}
