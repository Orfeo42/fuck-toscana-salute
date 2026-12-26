import { Divider, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { Check, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { JSX, SubmitEvent as FormSubmitEvent } from "react";

import { api, type ReportRowBody } from "../../api/client";
import { FacilityInput } from "../../components/FacilityInput";
import { IconAction } from "../../components/IconAction";
import { registerDraft, takeDraft } from "../../lib/proxySession";

interface Props {
  row: ReportRowBody;
  onChanged: () => void;
}

interface LocalReportDraft {
  title: string;
  date: string;
  provider: string;
}

function isLocalReportDraft(value: unknown): value is LocalReportDraft {
  return (
    typeof value === "object" &&
    value !== null &&
    "title" in value &&
    typeof value.title === "string" &&
    "date" in value &&
    typeof value.date === "string" &&
    "provider" in value &&
    typeof value.provider === "string"
  );
}

const saveFailed = "Salvataggio non riuscito";
const deleteFailed = "Eliminazione non riuscita";
const titleRequired = "Il titolo è obbligatorio";

export function LocalReportEditor({ row, onChanged }: Props): JSX.Element {
  const recordId = row.ref.abstractId;
  const savedTitle = row.customTitle ?? "";
  const savedDate = row.editDate ?? "";
  const savedProvider = row.provider;
  const [restored] = useState(() => {
    const draft = takeDraft("local-report", recordId);
    return isLocalReportDraft(draft) ? draft : undefined;
  });
  const [title, setTitle] = useState(restored?.title ?? savedTitle);
  const [date, setDate] = useState(restored?.date ?? savedDate);
  const [provider, setProvider] = useState(restored?.provider ?? savedProvider);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(
    () =>
      registerDraft("local-report", recordId, () =>
        title === savedTitle && date === savedDate && provider === savedProvider
          ? undefined
          : { title, date, provider },
      ),
    [recordId, title, date, provider, savedTitle, savedDate, savedProvider],
  );

  const save = async (): Promise<void> => {
    const trimmedTitle = title.trim();
    if (trimmedTitle === "") {
      setError(titleRequired);
      return;
    }
    const trimmedProvider = provider.trim();
    setBusy(true);
    setError(undefined);
    try {
      const { response } = await api.PUT("/api/reports/local", {
        body: {
          id: row.ref.abstractId,
          title: trimmedTitle,
          ...(date === "" ? {} : { date }),
          ...(trimmedProvider === "" ? {} : { provider: trimmedProvider }),
        },
      });
      if (!response.ok) {
        setError(saveFailed);
        return;
      }
      onChanged();
    } catch {
      setError(saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const { response } = await api.DELETE("/api/reports/local", {
        body: { id: row.ref.abstractId },
      });
      if (!response.ok) {
        setError(deleteFailed);
        setConfirming(false);
        return;
      }
      onChanged();
    } catch {
      setError(deleteFailed);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: FormSubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void save();
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="sm">
        <TextInput
          label="Titolo"
          value={title}
          onChange={(event) => {
            setTitle(event.currentTarget.value);
          }}
        />
        <TextInput
          label="Data"
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.currentTarget.value);
          }}
        />
        <FacilityInput
          label="Struttura"
          value={provider}
          onChange={setProvider}
        />
        {error === undefined ? null : (
          <Text size="sm" c="red" role="alert">
            {error}
          </Text>
        )}
        <Group justify="flex-end" gap="xs">
          <IconAction
            label="Salva modifiche"
            icon={Check}
            type="submit"
            tone="primary"
            loading={busy}
          />
        </Group>
        <Divider mt="md" />
        <Stack gap="xs">
          <Text size="sm" c="dimmed">
            Elimina il referto caricato e i suoi collegamenti.
          </Text>
          <Group justify="flex-end" gap="xs">
            <IconAction
              label="Elimina referto"
              icon={Trash2}
              tone="danger"
              disabled={busy}
              onClick={() => {
                setConfirming(true);
              }}
            />
          </Group>
        </Stack>
      </Stack>
      {confirming ? (
        <Modal
          opened
          onClose={() => {
            setConfirming(false);
          }}
          title="Eliminare il referto?"
          centered
        >
          <Stack gap="sm">
            <Text>Il referto caricato verrà eliminato definitivamente.</Text>
            <Group justify="flex-end" gap="xs">
              <IconAction
                label="Annulla"
                icon={X}
                onClick={() => {
                  setConfirming(false);
                }}
              />
              <IconAction
                label="Elimina"
                icon={Trash2}
                tone="danger"
                loading={busy}
                onClick={() => {
                  void remove();
                }}
              />
            </Group>
          </Stack>
        </Modal>
      ) : null}
    </form>
  );
}
