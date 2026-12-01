# Logistics Management Panel

The #logistics section is the management workspace for the backend logistics subsystem.

It reads and updates:
- GET /logistics/admin/policy
- PATCH /logistics/admin/policy
- GET /logistics/admin/shipments
- POST /logistics/admin/batching/run

The screen exposes vehicle matching rules, consolidation thresholds, interprovincial minimums and waiting time, cold-chain and fragile-cargo capabilities, and shipment financial summaries.

The panel does not calculate driver payout or platform margin. All financial calculations are performed by the backend. The editable driver-cost ratio is a policy input; the customer freight already collected at checkout remains unchanged.
