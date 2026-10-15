import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatScore, formatUtc } from "@/lib/incidentgpt/format";
import type { IncidentSummary } from "@/lib/incidentgpt/schemas";

/**
 * The incident list. Presentational: it takes plain props and knows nothing about
 * fetching, so it can be restyled freely.
 *
 * Wording matters here. A past incident is "aged out", never "resolved": nothing in
 * the pipeline verifies that an old incident was fixed. An abstention is shown as an
 * abstention, not a blank diagnosis.
 */
export function IncidentTable({
  items,
  onOpen,
}: {
  items: IncidentSummary[];
  onOpen: (incidentId: string) => void;
}) {
  if (items.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No incidents.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>State</TableHead>
          <TableHead>Workload</TableHead>
          <TableHead>Diagnosis</TableHead>
          <TableHead>Score</TableHead>
          <TableHead>Stage</TableHead>
          <TableHead>Detected</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.incident_id}>
            <TableCell className="whitespace-nowrap">
              {item.state === "active" ? (
                <Badge className="bg-success/20 text-success hover:bg-success/20">Active</Badge>
              ) : (
                <Badge variant="outline">Past</Badge>
              )}
              {item.aged_out && (
                <span
                  className="ml-2 text-xs text-muted-foreground"
                  title="Nothing has verified that this was fixed"
                >
                  aged out
                </span>
              )}
            </TableCell>
            <TableCell>
              <a
                href={`/incidents/${item.incident_id}`}
                className="font-medium underline-offset-4 hover:underline"
                onClick={(event) => {
                  // Let the browser handle new-tab / modified clicks; navigate in-app otherwise.
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
                    return;
                  event.preventDefault();
                  onOpen(item.incident_id);
                }}
              >
                {item.workload ?? item.fingerprint}
              </a>
              {item.signal_count > 1 && (
                <span className="ml-2 text-xs text-muted-foreground">
                  {item.signal_count} signals
                </span>
              )}
            </TableCell>
            <TableCell>
              {item.abstained ? (
                <span className="text-warning">Abstained</span>
              ) : item.top_category ? (
                <span>{item.top_category}</span>
              ) : (
                <span className="text-muted-foreground">Pending</span>
              )}
            </TableCell>
            <TableCell className="font-mono">
              {item.top_score !== null ? <span>{formatScore(item.top_score)}</span> : "—"}
            </TableCell>
            <TableCell className="font-mono text-xs">{item.pipeline_stage}</TableCell>
            <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
              {formatUtc(item.detected_at)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
