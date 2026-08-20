import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { PlusIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { toErrorMessage } from "../../../utils/error";
import { brainRequest } from "../shared";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

interface Inquiry {
  id: number;
  question: string;
  status: string;
  scopeType: string;
}

export function LensInquirySelector({
  selectedId,
  onSelect,
}: {
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}): React.ReactElement {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [inputValue, setInputValue] = useState("");

  useEffect(() => {
    brainRequest<{ items: Inquiry[] }>("lens.listInquiries", {}).then(
      (res) => setInquiries(res?.items ?? []),
      (e) => {
        toast.error(
          toErrorMessage(e) || getString("lens-inquiry-load-failed"),
        );
        setInquiries([]);
      },
    );
  }, []);

  async function handleCreate() {
    const question = inputValue.trim();
    if (!question) return;
    try {
      const res = await brainRequest<{ id: number }>("lens.createInquiry", {
        question,
        scopeType: "mixed",
        scope: {},
      });
      if (!res) {
        throw new Error(getString("lens-inquiry-create") + ": no id returned");
      }
      onSelect(res.id);
      const refreshed = await brainRequest<{ items: Inquiry[] }>(
        "lens.listInquiries",
        {},
      );
      setInquiries(refreshed?.items ?? []);
      setCreating(false);
      setInputValue("");
    } catch (e) {
      toast.error(
        `${getString("lens-inquiry-create-failed")}: ${toErrorMessage(e)}`,
      );
    }
  }

  return (
    <div className="lens-inquiry-selector">
      <Select
        className="lens-inquiry-select"
        value={selectedId != null ? String(selectedId) : ""}
        onChange={(v) => onSelect(v ? Number(v) : null)}
        options={[
          { value: "", label: getString("lens-empty-no-inquiry") },
          ...inquiries.map((i) => ({
            value: String(i.id),
            label: `#${i.id} · ${i.question}`,
          })),
        ]}
      />
      {creating ? (
        <div className="lens-inquiry-create-inline">
          <Input
            className="leadero-form-input lens-inquiry-create-input"
            type="text"
            placeholder={getString("lens-inquiry-question")}
            value={inputValue}
            autoFocus
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleCreate();
              }
              if (e.key === "Escape") {
                setCreating(false);
                setInputValue("");
              }
            }}
          />
          <Button
            size="sm"
            variant="default"
            onClick={handleCreate}
            disabled={!inputValue.trim()}
          >
            {getString("common-done")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setCreating(false);
              setInputValue("");
            }}
          >
            {getString("btn-cancel")}
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
          <PlusIconSvg size={ICON.sm} />
          {getString("lens-inquiry-create")}
        </Button>
      )}
    </div>
  );
}
