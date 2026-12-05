# Mauli – konkrétny ER model (SQL návrh na kontrolu)

Tento dokument zodpovedá lokálnej návrhovej migrácii `supabase/migrations/202612050001_household_core.sql`. Migrácia je iba návrh na kontrolu; nebola spustená. Zahŕňa prvý rez: účty a rodinu, oprávnenia, nehnuteľnosť/pôdorysy, merače a tarify, opakované úlohy/kalendár a autorizáciu súkromných súborov. Ostatné moduly aplikácie nie sú v tejto migrácii vytvorené.

## Identita a rodina

- `profiles(user_id, display_name, created_at, updated_at)`: vlastný profil, FK na `auth.users`.
- `families(id, name, created_by, created_at)`: rodinný priestor.
- `family_members(id, family_id, user_id, status, joined_at, created_at)`: unikátne členstvo používateľa v rodine; aktuálny rez podporuje `active` a `revoked`.
- `permission_groups(id, family_id, name, is_system, created_at)`, `permission_group_rules(family_id, group_id, module_key, operation)` a `member_permission_groups(family_id, member_id, group_id)`: aditívne pravidlá; všetky vzťahy kontrolujú rodinné ID cez zložené FK.
- `public.create_my_first_family(name)`: jednorazový authenticated bootstrap, ktorý z `auth.uid()` vytvorí najviac jednu vlastnú rodinu, aktívneho člena a skupinu Owner s explicitnými pravidlami. Neskoršie pozvánky ani správa členov/skupín zatiaľ nie sú implementované.

## Nehnuteľnosť a pôdorysy

- `properties(id, family_id, name, property_type, address, created_by, created_at)`.
- `property_areas(id, family_id, property_id, parent_area_id, name, area_type, created_at)`.
- `stored_files(id, family_id, bucket_id, object_path, module_key, purpose, mime_type, size_bytes, uploaded_by, created_at)`; povolené účely sú `floorplan` a `meter_photo`.
- `property_plans(id, family_id, property_id, area_id, stored_file_id, floor_label, layer_name, version, image_width, image_height, created_at)`.
- `property_plan_markers(id, family_id, property_id, property_plan_id, area_id, x_fraction, y_fraction, label, created_at)`; súradnice sú v rozsahu 0–1.
- Známe podklady zostávajú lokálne: `D:\Mauli\podorys_Halan_1.png` (1. NP) a `D:\Mauli\podorys_Halan_2.png` (2. NP). Migrácia ich nenahráva.

## Spotreba a tarify

- `meters(id, family_id, property_id, area_id, name, utility_type, unit, status, installed_at, created_by, created_at)`. Elektrina používa `kWh`, voda a plyn `m3`; typ `other` má vlastnú jednotku.
- `meter_readings(id, family_id, meter_id, value, unit, read_at, entry_method, photo_file_id, recorded_by, recorded_at, supersedes_reading_id, correction_note)`. Odpočet je append-only cez klienta; korekcia vytvorí nový riadok odkazujúci na predošlý. OCR odpočet vyžaduje fotografiu a vkladá sa až po potvrdení používateľom. Neuchováva sa OCR text ani confidence.
- `utility_tariffs(id, family_id, meter_id, valid_from, valid_to, unit_rate, fixed_amount, fixed_period, currency, created_at)`. Sadzba a fixný poplatok sú oddelené, aby grafy vedeli rozlíšiť nameranú spotrebu a odhad nákladov.
- Návrh zatiaľ nevynucuje neprekrývanie taríf ani výpočet fakturačných intervalov; to musí vyriešiť aplikačná/serverová logika pred použitím nákladových grafov.

## Úlohy a kalendár

- `task_templates(id, family_id, title, details, recurrence, interval_count, starts_on, ends_on, local_time, timezone, assigned_member_id, is_active, created_by, created_at, updated_at)`: `daily` alebo `weekly`, vrátane miestneho času a časového pásma.
- `task_occurrences(id, family_id, template_id, scheduled_for, status, completed_by, completed_at, created_at)`: unikátna dvojica šablóna+dátum zamedzí duplicitám. Dokončené riadky nemožno klientom upraviť ani odstrániť.
- `calendar_events(id, family_id, title, details, starts_at, ends_at, timezone, created_by, created_at)`.
- `shopping_lists(id, family_id, name, created_by, created_at)` and `shopping_list_items(id, family_id, list_id, name, quantity, is_checked, created_by, created_at)` for one shared household list in the first UI slice.
- SQL zaručuje jedinečnosť výskytu a chráni dokončenú históriu. Generovanie výskytov a premietnutie zmeny šablóny na budúce nedokončené výskyty je aplikačná/RPC práca, ktorá v tomto SQL návrhu ešte nie je.

## Základné integritné pravidlá

- Rodinné väzby používajú zložené FK `(family_id, id)` tam, kde treba zabrániť prepojeniu naprieč rodinami.
- UUID sú generované databázou; autor/zapisovateľ má serverový default `auth.uid()` a klient nedostáva update grant na auditné stĺpce.
- Časy sú `timestamptz`, dátumy bez času `date`, sadzby a stavy meračov `numeric`.
- Odpočet sa nemaže/neprepisuje cez klienta. Mazanie completed occurrence je zakázané RLS.
- Detailné RLS a Storage hranice sú v `docs/RLS_STORAGE_POLICY.md`.

## Mimo rozsahu tejto migrácie

Pozvánky, audit log, financie, príjmy, sporenie, nákupy, sklad, zariadenia, vozidlá, záhrada, recepty, OCR engine, automatické plánovanie úloh, e-mailové notifikácie a migrácia reálnych dát. Tieto časti vyžadujú samostatný návrh a migrácie.


