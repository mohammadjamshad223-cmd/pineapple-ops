"use client";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Text, Heading } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import {
  ChartBarIcon,
  FlagIcon,
  UserGroupIcon,
  CurrencyDollarIcon,
  ClipboardDocumentListIcon,
  CameraIcon,
  StarIcon,
  Cog6ToothIcon,
  DocumentMagnifyingGlassIcon,
  ChevronRightIcon,
  ArchiveBoxIcon,
  ClockIcon,
  KeyIcon,
} from "@heroicons/react/24/outline";
import { money } from "@/lib/format";

const LINKS = [
  ["/admin/labor", ClockIcon, "Labor", "Hours, pay and labor % by week or month, payroll CSV"],
  ["/admin/inventory", ArchiveBoxIcon, "Inventory", "Opening and closing counts, usage, items"],
  ["/employees", UserGroupIcon, "Employees & wages", "Add staff, set pay (MOD can too), fix clock times"],
  ["/admin/menu", CurrencyDollarIcon, "Menu & prices", "Packages, add-ons, membership, discounts"],
  ["/admin/checklists", ClipboardDocumentListIcon, "Checklists", "Opening, mid-shift, closing and per-car lists"],
  ["/admin/photos", CameraIcon, "Photo angles", "Which photos every car needs"],
  ["/members", StarIcon, "Members", "Membership list"],
  ["/admin/settings", Cog6ToothIcon, "Settings", "Hours, review link, labor target, flag sensitivity"],
  ["/admin/api-keys", KeyIcon, "API keys (Grok)", "Let Grok read the daily summary"],
  ["/admin/audit", DocumentMagnifyingGlassIcon, "Audit log", "Every change: who, what, when, old and new value"],
] as const;

function IconTile({ icon: Ico }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <span className="flex size-10 items-center justify-center rounded-xl bg-white text-zinc-800 shadow-sm ring-1 ring-black/5">
      <Ico className="size-5" />
    </span>
  );
}

export function OwnerHub({ openFlags, cars, revenue }: { openFlags: number; cars: number; revenue: number }) {
  return (
    <VStack gap={6} className="fade-up">
      <Heading level={1}>Owner</Heading>

      <Card elevation="low">
        <VStack gap={4}>
          <HStack justify="between" align="start">
            <VStack gap={0.5}>
              <Text type="supporting">Today so far</Text>
              <Text type="display-2" hasTabularNumbers>
                {money(revenue)}
              </Text>
              <Text type="supporting">{cars} cars closed</Text>
            </VStack>
            <span className="flex size-12 items-center justify-center rounded-2xl bg-brand text-black">
              <ChartBarIcon className="size-6" />
            </span>
          </HStack>
          <Button label="Open tonight's report" variant="primary" size="lg" width="100%" href="/admin/report" />
        </VStack>
      </Card>

      <List hasDividers>
        <Item
          href="/admin/flags"
          label="Flags to review"
          description={openFlags ? "Possible shortcuts or cheating the system spotted" : "Nothing waiting. Nice."}
          startContent={<IconTile icon={FlagIcon} />}
          endContent={
            <HStack gap={2} align="center">
              {openFlags > 0 && <Badge variant="error" label={String(openFlags)} />}
              <ChevronRightIcon className="size-4 text-zinc-400" />
            </HStack>
          }
        />
        {LINKS.map(([href, icon, title, sub]) => (
          <Item
            key={href}
            href={href}
            label={title}
            description={sub}
            startContent={<IconTile icon={icon} />}
            endContent={<ChevronRightIcon className="size-4 text-zinc-400" />}
          />
        ))}
      </List>
    </VStack>
  );
}
