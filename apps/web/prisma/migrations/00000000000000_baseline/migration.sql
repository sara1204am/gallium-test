-- Squashed baseline migration.
--
-- This collapses the original 122 tiered migrations (2026-05-12 .. 2026-06-23)
-- into a single baseline. It is generated from `pg_dump --schema-only` of a
-- database with all 122 migrations applied, so it reproduces the schema with
-- FULL fidelity — including objects Prisma's `migrate diff` cannot model
-- (materialized views mv_beneficiary_stats / mv_office_load, the partial index
-- on form_standalone, the lower(email) expression-unique index on
-- person_account, CHECK constraints, and exact column nullability).
--
-- PROD IS NEVER RE-RUN through this file: production reconciles via
--   prisma migrate resolve --applied 00000000000000_baseline
-- which marks it applied WITHOUT executing any DDL. See the PR description.
--
--
-- PostgreSQL database dump
--


-- Dumped from database version 16.14 (Debian 16.14-1.pgdg12+1)
-- Dumped by pg_dump version 16.14 (Debian 16.14-1.pgdg12+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: vector; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;


--
-- Name: EXTENSION vector; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION vector IS 'vector data type and ivfflat and hnsw access methods';


--
-- Name: ChangeType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ChangeType" AS ENUM (
    'CREATE',
    'UPDATE',
    'DELETE',
    'IMPORT',
    'AI_GENERATED',
    'REVERT',
    'PUBLISH',
    'RESTORE'
);


--
-- Name: ConsentAudience; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ConsentAudience" AS ENUM (
    'staff',
    'subject'
);


--
-- Name: OfficeType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."OfficeType" AS ENUM (
    'HQ',
    'REGIONAL_OFFICE',
    'HOSPITAL',
    'CLINIC',
    'PHARMACY',
    'LABORATORY',
    'ADMINISTRATIVE',
    'WAREHOUSE',
    'FIELD_OFFICE',
    'OTHER'
);


--
-- Name: SessionKind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."SessionKind" AS ENUM (
    'STAFF',
    'PORTAL'
);


--
-- Name: TranslationNotificationType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TranslationNotificationType" AS ENUM (
    'VERSION_PUBLISHED',
    'SYNC_FAILED',
    'IMPORT_COMPLETE',
    'AI_JOB_DONE',
    'VALIDATION_ERROR',
    'KEY_ORPHANED',
    'AI_CHECK_DONE'
);


--
-- Name: TranslationValueStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TranslationValueStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED'
);


--
-- Name: VersionStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."VersionStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED'
);


--
-- Name: VersionSyncStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."VersionSyncStatus" AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'COMPLETED',
    'FAILED'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    code character varying(16) NOT NULL,
    name character varying(200) NOT NULL,
    name_translations jsonb,
    description text,
    description_translations jsonb,
    icon character varying(100),
    color character varying(9)
);


--
-- Name: activity_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_event (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    activity_id character varying(50) NOT NULL,
    center_id character varying(50),
    service_id character varying(50),
    session_id character varying(50),
    specialist_id character varying(50),
    hours numeric(6,2) DEFAULT 0 NOT NULL,
    hours_kind character varying(20) DEFAULT 'direct'::character varying NOT NULL,
    event_date timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    notes text,
    created_by character varying(50),
    delivery_mode character varying(40),
    location_detail character varying(200)
);


--
-- Name: activity_event_specialist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_event_specialist (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    activity_event_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    is_creator boolean DEFAULT false NOT NULL
);


--
-- Name: address_book; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.address_book (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL,
    status boolean DEFAULT true NOT NULL,
    first_name character varying(50) NOT NULL,
    last_name character varying(50) NOT NULL,
    email character varying(100),
    phone character varying(150),
    address text,
    contact_type character varying(50),
    office_id character varying(50),
    "jobCt" character varying(50),
    notes text,
    soft_delete boolean DEFAULT false NOT NULL,
    created_by character varying(50) NOT NULL,
    emails jsonb DEFAULT '[]'::jsonb NOT NULL,
    gravatar_hash character varying(64),
    linked_entity_id character varying(50),
    linked_entity_type character varying(50),
    organization character varying(200),
    phones jsonb DEFAULT '[]'::jsonb NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    latitude double precision,
    longitude double precision,
    geocoded_at timestamp(0) without time zone,
    geocoding_provider character varying(20),
    accessibility_notes text,
    ai_score double precision,
    consent_date timestamp(0) without time zone,
    consent_given boolean DEFAULT false NOT NULL,
    embedding public.vector(1536),
    enriched_json jsonb,
    follow_up_at timestamp(0) without time zone,
    language_pref character varying(50),
    last_contacted_at timestamp(0) without time zone,
    merged_into_id character varying(50),
    tags jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_by character varying(50)
);


--
-- Name: address_book_relationship; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.address_book_relationship (
    id character varying(50) NOT NULL,
    from_id character varying(50) NOT NULL,
    to_id character varying(50) NOT NULL,
    relationship_type character varying(50) NOT NULL
);


--
-- Name: address_book_saved_search; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.address_book_saved_search (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    office_id character varying(50),
    name character varying(100) NOT NULL,
    filters jsonb NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ai_capability; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_capability (
    key character varying(64) NOT NULL,
    tier integer NOT NULL,
    default_enabled boolean NOT NULL,
    visibility character varying(32) NOT NULL,
    description text NOT NULL
);


--
-- Name: ai_eval; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_eval (
    id character varying(100) NOT NULL,
    surface character varying(50) NOT NULL,
    description character varying(255) NOT NULL,
    input jsonb NOT NULL,
    expected text NOT NULL,
    actual text,
    passed boolean DEFAULT false NOT NULL,
    last_passed timestamp(0) without time zone,
    last_run_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: ai_prompt_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_prompt_log (
    id character varying(50) NOT NULL,
    user_id character varying(50),
    feature character varying(50) NOT NULL,
    model character varying(100) NOT NULL,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    duration_ms integer DEFAULT 0 NOT NULL,
    status character varying(20) DEFAULT 'ok'::character varying NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    office_id character varying(50),
    surface character varying(30) DEFAULT 'web'::character varying NOT NULL
);


--
-- Name: alert; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alert (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    user_id character varying(50) NOT NULL,
    title character varying(100) NOT NULL,
    content text NOT NULL,
    priority integer DEFAULT 1 NOT NULL,
    type integer DEFAULT 1 NOT NULL,
    scheduled_at timestamp(0) without time zone,
    sent boolean DEFAULT false NOT NULL,
    soft_delete boolean DEFAULT false,
    entity_id character varying(50),
    entity_model character varying(50)
);


--
-- Name: alert_recipient; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alert_recipient (
    id character varying(50) NOT NULL,
    alert_id character varying(50) NOT NULL,
    recipient_type character varying(20) NOT NULL,
    recipient_id character varying(50)
);


--
-- Name: alert_template; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alert_template (
    id character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    title character varying(100) NOT NULL,
    content text NOT NULL,
    type integer DEFAULT 1 NOT NULL,
    priority integer DEFAULT 1 NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: alert_user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alert_user (
    id character varying(50) NOT NULL,
    alert_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    read_at timestamp(0) without time zone
);


--
-- Name: anonymizer_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.anonymizer_log (
    id character varying(50) NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id character varying(50) NOT NULL,
    requested_by character varying(50) NOT NULL,
    fields_redacted text[] NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    error text,
    job_id character varying(100),
    created_at timestamp(3) without time zone DEFAULT now() NOT NULL,
    completed_at timestamp(3) without time zone
);


--
-- Name: anonymizer_preset; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.anonymizer_preset (
    id character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    rule character varying(120) NOT NULL,
    icon character varying(50),
    created_by character varying(50) NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);


--
-- Name: audit_access_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_access_log (
    id character varying(50) NOT NULL,
    admin_user_id character varying(50) NOT NULL,
    log_type character varying(100) NOT NULL,
    search_criteria jsonb NOT NULL,
    result_count integer NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ip_address character varying(50) NOT NULL,
    deleted_at timestamp(3) without time zone
);


--
-- Name: beneficiary; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.beneficiary (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    first_name character varying(255),
    last_name character varying(255),
    email character varying(254),
    username character varying(255),
    password character varying(255),
    gender_ct character varying(50),
    grade_level character varying(50),
    city_ct character varying(100),
    teacher_ct character varying(255),
    birth_date date,
    photo character varying(2048),
    object_field jsonb,
    status character varying(50) DEFAULT 'active'::character varying,
    soft_delete boolean DEFAULT false,
    office_id character varying(50),
    version integer DEFAULT 0 NOT NULL,
    last_synced_at timestamp(0) without time zone,
    address_city character varying(100),
    address_country_ct character varying(50),
    address_postal_code character varying(20),
    address_state character varying(100),
    address_street character varying(255),
    deletion_requested_at timestamp(0) without time zone,
    education_level_ct character varying(50),
    email_verified boolean DEFAULT false,
    email_verified_at timestamp(0) without time zone,
    failed_login_count integer DEFAULT 0 NOT NULL,
    last_failed_login_at timestamp(0) without time zone,
    last_login_at timestamp(0) without time zone,
    locked_until timestamp(0) without time zone,
    marital_status_ct character varying(50),
    occupation character varying(120),
    onboarding_completed_at timestamp(0) without time zone,
    password_changed_at timestamp(0) without time zone,
    phone character varying(50),
    preferred_language character varying(10) DEFAULT 'en'::character varying,
    session_version integer DEFAULT 0 NOT NULL,
    timezone character varying(64),
    profile_photo_dms_id character varying(50),
    tags text[] DEFAULT ARRAY[]::text[],
    soft_deleted_at timestamp(0) without time zone,
    last_status_change_at timestamp(0) without time zone,
    last_status_change_reason character varying(500),
    case_archived_at timestamp(0) without time zone,
    case_archived_by character varying(50),
    case_close_reason character varying(500),
    case_closed_at timestamp(0) without time zone,
    case_closed_by character varying(50),
    case_status character varying(20) DEFAULT 'open'::character varying,
    case_type character varying(50),
    case_code character varying(30),
    assigned_worker_id character varying(50),
    referral_date date,
    risk_level_ct character varying(50)
);


--
-- Name: beneficiary_contact; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.beneficiary_contact (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    relationship character varying(50) NOT NULL,
    primary_contact boolean DEFAULT false NOT NULL,
    phone character varying(50),
    email character varying(100),
    notes text,
    created_by character varying(50)
);


--
-- Name: beneficiary_form_assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.beneficiary_form_assignment (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    assigned_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    assigned_by character varying(50),
    due_at timestamp(0) without time zone,
    completed_at timestamp(0) without time zone,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    note text,
    approval_required boolean DEFAULT false NOT NULL,
    approved_at timestamp(0) without time zone,
    approved_by character varying(50),
    approver_roles jsonb,
    form_status character varying(30),
    rejection_reason text
);


--
-- Name: beneficiary_note; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.beneficiary_note (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    color character varying(20) DEFAULT 'yellow'::character varying NOT NULL,
    x integer DEFAULT 40 NOT NULL,
    y integer DEFAULT 40 NOT NULL,
    w integer DEFAULT 230 NOT NULL,
    h integer DEFAULT 165 NOT NULL,
    z_index integer DEFAULT 1 NOT NULL,
    created_by character varying(50),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL
);


--
-- Name: broadcast_recipient; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.broadcast_recipient (
    id character varying(50) NOT NULL,
    broadcasting_id character varying(50) NOT NULL,
    external_id character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    email character varying(200),
    extra_params jsonb,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    generated_id character varying(50),
    error_message text,
    processed_at timestamp(3) without time zone
);


--
-- Name: broadcasting; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.broadcasting (
    id character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    template_id character varying(50) NOT NULL,
    requested_by character varying(50) NOT NULL,
    shared_params jsonb NOT NULL,
    delivery jsonb NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    total_count integer NOT NULL,
    sent_count integer DEFAULT 0 NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    started_at timestamp(3) without time zone,
    completed_at timestamp(3) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: bug_report; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bug_report (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    description text NOT NULL,
    severity character varying(20) NOT NULL,
    page_url text,
    user_agent text,
    answers jsonb NOT NULL,
    screenshot_key text,
    recording_key text,
    recent_actions jsonb NOT NULL,
    status character varying(20) DEFAULT 'open'::character varying NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL,
    priority character varying(20) DEFAULT 'medium'::character varying,
    duplicate_of character varying(50),
    embedding public.vector(1536),
    console_errors jsonb DEFAULT '[]'::jsonb NOT NULL,
    steps text,
    title character varying(255) NOT NULL
);


--
-- Name: bug_report_analytics_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bug_report_analytics_cache (
    id character varying(50) NOT NULL,
    generated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    data jsonb NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL
);


--
-- Name: bug_report_assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bug_report_assignment (
    id character varying(50) NOT NULL,
    bug_report_id character varying(50) NOT NULL,
    assignee_email character varying(255) NOT NULL,
    assignee_name character varying(255),
    assigned_by_id character varying(50) NOT NULL,
    assigned_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: bug_report_comment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bug_report_comment (
    id character varying(50) NOT NULL,
    bug_report_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    content text NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL
);


--
-- Name: bug_report_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bug_report_history (
    id character varying(50) NOT NULL,
    bug_report_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    from_status character varying(20) NOT NULL,
    to_status character varying(20) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: casbin_rule; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.casbin_rule (
    id integer NOT NULL,
    ptype text NOT NULL,
    v0 text,
    v1 text,
    v2 text,
    v3 text,
    v4 text,
    v5 text
);


--
-- Name: casbin_rule_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.casbin_rule_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: casbin_rule_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.casbin_rule_id_seq OWNED BY public.casbin_rule.id;


--
-- Name: catalog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.catalog (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    code character varying(100) NOT NULL,
    name character varying(255),
    description text,
    office_id character varying(50),
    soft_delete boolean DEFAULT false,
    description_translations jsonb,
    name_translations jsonb,
    project_id character varying(50),
    scope character varying(20) DEFAULT 'global'::character varying NOT NULL,
    fe_uid character(8),
    fe_aliases jsonb,
    fe_editable boolean DEFAULT true NOT NULL,
    fe_title text,
    fe_note text,
    fe_component_id character varying(50),
    fe_options jsonb,
    icon character varying(50),
    parent_catalog_id character varying(50),
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: catalog_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.catalog_dependency (
    id character varying(50) NOT NULL,
    child_id character varying(50) NOT NULL,
    parent_id character varying(50) NOT NULL
);


--
-- Name: catalog_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.catalog_item (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    catalog_id character varying(50) NOT NULL,
    code character varying(100) NOT NULL,
    label character varying(255),
    parent_item_id character varying(50),
    sort_order integer DEFAULT 0,
    active boolean DEFAULT true NOT NULL,
    soft_delete boolean DEFAULT false,
    object_field jsonb,
    label_translations jsonb
);


--
-- Name: center; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.center (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    code character varying(16) NOT NULL,
    name character varying(200) NOT NULL,
    name_translations jsonb,
    description text,
    description_translations jsonb,
    icon character varying(100),
    color character varying(9)
);


--
-- Name: center_enrollment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.center_enrollment (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    center_id character varying(50) NOT NULL,
    status character varying(20) DEFAULT 'open'::character varying NOT NULL,
    enrolled_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    enrolled_by character varying(50),
    closed_at timestamp(0) without time zone,
    closed_by character varying(50),
    close_reason character varying(500),
    recommended_by character varying(255),
    notes text,
    enrollment_reason_code character varying(50),
    closure_reason_code character varying(50)
);


--
-- Name: center_required_doc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.center_required_doc (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    center_id character varying(50) NOT NULL,
    dms_def_id character varying(50) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: center_service; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.center_service (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    center_id character varying(50) NOT NULL,
    service_id character varying(50) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: comms_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comms_log (
    id character varying(50) NOT NULL,
    contact_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    action_type character varying(20) NOT NULL,
    direction character varying(5) DEFAULT 'out'::character varying NOT NULL,
    subject character varying(255),
    body text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: consent_acceptance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consent_acceptance (
    id character varying(50) NOT NULL,
    agreement_id character varying(50) NOT NULL,
    translation_id character varying(50) NOT NULL,
    subject_type character varying(20) NOT NULL,
    subject_id character varying(50) NOT NULL,
    accepted_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ip character varying(50)
);


--
-- Name: consent_agreement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consent_agreement (
    id character varying(50) NOT NULL,
    version_id character varying(50) NOT NULL,
    audience public."ConsentAudience" NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    expires_at timestamp(3) without time zone,
    parent_id character varying(50),
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    created_by_id character varying(50) NOT NULL
);


--
-- Name: consent_translation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consent_translation (
    id character varying(50) NOT NULL,
    agreement_id character varying(50) NOT NULL,
    lang character varying(10) NOT NULL,
    default_lang boolean DEFAULT false NOT NULL,
    title character varying(200) NOT NULL,
    content text NOT NULL
);


--
-- Name: custom_query_definition; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.custom_query_definition (
    id character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    description text,
    models jsonb NOT NULL,
    relations jsonb NOT NULL,
    columns jsonb NOT NULL,
    filters jsonb NOT NULL,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    soft_delete boolean DEFAULT false
);


--
-- Name: dashboard; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dashboard (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    name character varying(120) NOT NULL,
    icon character varying(60),
    is_default boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    config jsonb NOT NULL,
    layout jsonb NOT NULL,
    soft_delete boolean DEFAULT false,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: data_import_batch; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_import_batch (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    office_id character varying(50),
    entity_type character varying(50) DEFAULT 'beneficiary'::character varying NOT NULL,
    file_name character varying(255) NOT NULL,
    status character varying(20) DEFAULT 'MAPPING'::character varying NOT NULL,
    mapping jsonb DEFAULT '{}'::jsonb NOT NULL,
    imported_count integer DEFAULT 0 NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    total_rows integer DEFAULT 0 NOT NULL,
    job_id character varying(100),
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL,
    child_entity_type character varying(50),
    child_fk_column character varying(50),
    child_fk_lookup character varying(20),
    "duplicateStrategy" character varying(20) DEFAULT 'skip'::character varying NOT NULL,
    file_encoding character varying(20),
    file_key_child character varying(500),
    file_key_parent character varying(500),
    level character varying(10) DEFAULT 'SINGLE'::character varying NOT NULL,
    parent_entity_type character varying(50),
    parent_key_column character varying(50),
    upsert_key character varying(50),
    "validationStatus" character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    validation_errors jsonb
);


--
-- Name: data_import_row; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_import_row (
    id character varying(50) NOT NULL,
    batch_id character varying(50) NOT NULL,
    row_index integer NOT NULL,
    entity_id character varying(50),
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    error text,
    raw_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    operation character varying(10) DEFAULT 'CREATE'::character varying NOT NULL,
    diff_json jsonb,
    field_errors jsonb,
    level character varying(10) DEFAULT 'PARENT'::character varying NOT NULL,
    parent_row_id character varying(50)
);


--
-- Name: data_import_template; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_import_template (
    id character varying(50) NOT NULL,
    owner_id character varying(50) NOT NULL,
    office_id character varying(50),
    name character varying(255) NOT NULL,
    entity_type character varying(50) NOT NULL,
    level character varying(10) DEFAULT 'SINGLE'::character varying NOT NULL,
    parent_mapping jsonb,
    child_mapping jsonb,
    is_shared_with_office boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: dms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dms (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false,
    user_id character varying(50) NOT NULL,
    dms_def_id character varying(50),
    model character varying(100) NOT NULL,
    model_id character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    category_ct character varying(100),
    description text,
    file_name character varying(100) NOT NULL,
    file_path character varying(200) NOT NULL,
    file_size numeric(10,2),
    file_mime character varying(100),
    scan_status character varying(20) DEFAULT 'PENDING'::character varying,
    group_id character varying(50),
    parse_status character varying(20) DEFAULT 'PENDING'::character varying,
    parsed_text text,
    office_id character varying(50),
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    version integer DEFAULT 1 NOT NULL
);


--
-- Name: dms_chunk; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dms_chunk (
    id character varying(50) NOT NULL,
    document_id character varying(50) NOT NULL,
    chunk_index integer DEFAULT 0 NOT NULL,
    content text NOT NULL,
    embedding public.vector(1536),
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL
);


--
-- Name: dms_def; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dms_def (
    id character varying(50) NOT NULL,
    updated_at double precision DEFAULT 10 NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    soft_delete boolean DEFAULT false
);


--
-- Name: dms_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dms_log (
    id character varying(50) NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    user_id character varying(50) NOT NULL,
    ip_address character varying(45) NOT NULL,
    document_id character varying(50) NOT NULL,
    action_type character varying(50) NOT NULL,
    model character varying(100) NOT NULL,
    model_id character varying(50) NOT NULL,
    file_name character varying(100),
    success boolean DEFAULT true NOT NULL,
    is_archived boolean DEFAULT false NOT NULL,
    deleted_at timestamp(3) without time zone
);


--
-- Name: dms_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dms_version (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    document_id character varying(50) NOT NULL,
    version integer NOT NULL,
    file_name character varying(100) NOT NULL,
    file_path character varying(200) NOT NULL,
    file_size numeric(10,2),
    file_mime character varying(100),
    scan_status character varying(20) DEFAULT 'PENDING'::character varying,
    user_id character varying(50) NOT NULL
);


--
-- Name: donation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.donation (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    donated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    notes text,
    created_by character varying(50)
);


--
-- Name: donation_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.donation_item (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    code character varying(16) NOT NULL,
    name character varying(200) NOT NULL,
    name_translations jsonb,
    description text,
    description_translations jsonb,
    category_ct character varying(50),
    unit_ct character varying(50),
    icon character varying(100),
    color character varying(9)
);


--
-- Name: donation_line; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.donation_line (
    id character varying(50) NOT NULL,
    donation_id character varying(50) NOT NULL,
    donation_item_id character varying(50) NOT NULL,
    quantity numeric(10,2) DEFAULT 1 NOT NULL
);


--
-- Name: engagement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.engagement (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    pathway_id character varying(50) NOT NULL,
    engagement_status character varying(20) DEFAULT 'open'::character varying NOT NULL,
    subscribed_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    subscribed_by character varying(50),
    closed_at timestamp(0) without time zone,
    closed_by character varying(50),
    notes text
);


--
-- Name: enrollment_note; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_note (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    enrollment_id character varying(50) NOT NULL,
    body text NOT NULL,
    created_by character varying(50)
);


--
-- Name: entity_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entity_audit_log (
    id character varying(50) NOT NULL,
    model character varying(80) NOT NULL,
    entity_id character varying(50) NOT NULL,
    operation character varying(30) NOT NULL,
    user_id character varying(50),
    diff_json jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    import_batch_id character varying(50)
);


--
-- Name: entity_version_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entity_version_log (
    id character varying(50) NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id character varying(50) NOT NULL,
    version integer NOT NULL,
    snapshot jsonb NOT NULL,
    created_at timestamp(3) without time zone DEFAULT now() NOT NULL,
    import_batch_id character varying(50)
);


--
-- Name: fe_component; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_component (
    id character varying(50) NOT NULL,
    project_id character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    icon character varying(100) DEFAULT ''::character varying NOT NULL,
    color character varying(20) DEFAULT ''::character varying NOT NULL,
    common_fields jsonb DEFAULT '[]'::jsonb NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: fe_form_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_form_version (
    id character varying(50) NOT NULL,
    form_id character varying(50) NOT NULL,
    version integer NOT NULL,
    schema jsonb DEFAULT '[]'::jsonb NOT NULL,
    columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    choice_lists jsonb DEFAULT '{}'::jsonb NOT NULL,
    label character varying(255),
    notes text DEFAULT ''::text NOT NULL,
    change_summary jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by character varying(50)
);


--
-- Name: fe_project; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_project (
    id character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    code character varying(50) DEFAULT ''::character varying NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    languages jsonb DEFAULT '["en"]'::jsonb NOT NULL,
    default_language character varying(10) DEFAULT 'en'::character varying NOT NULL,
    active_component_id character varying(50),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: fe_service; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_service (
    id character varying(50) NOT NULL,
    project_id character varying(50) NOT NULL,
    component_id character varying(50),
    name character varying(255) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    color character varying(20),
    icon character varying(100),
    tab_label character varying(100),
    name_i18n jsonb,
    tab_label_i18n jsonb,
    description_i18n jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: fe_service_form; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_service_form (
    service_id character varying(50) NOT NULL,
    form_id character varying(50) NOT NULL
);


--
-- Name: fe_undo_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_undo_log (
    id character varying(50) NOT NULL,
    form_id character varying(50) NOT NULL,
    user_id character varying(50),
    user_name character varying(255),
    op_type character varying(50) NOT NULL,
    field_uid character(8),
    before_state jsonb,
    after_state jsonb,
    description text DEFAULT ''::text NOT NULL,
    is_undone boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: fe_workbench_form; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fe_workbench_form (
    id character varying(50) NOT NULL,
    project_id character varying(50) NOT NULL,
    component_id character varying(50),
    form_id character varying(100) DEFAULT ''::character varying NOT NULL,
    title character varying(255) DEFAULT ''::character varying NOT NULL,
    title_i18n jsonb,
    uid character(8),
    file_name character varying(255) DEFAULT ''::character varying NOT NULL,
    file_size integer DEFAULT 0 NOT NULL,
    file_type character varying(100) DEFAULT ''::character varying NOT NULL,
    file_key character varying(255),
    status character varying(30) DEFAULT 'uploaded'::character varying NOT NULL,
    service_group character varying(100),
    schema jsonb DEFAULT '[]'::jsonb NOT NULL,
    columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    choice_lists jsonb DEFAULT '{}'::jsonb NOT NULL,
    choice_list_meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    detected_type character varying(50),
    detected_languages jsonb,
    confidence double precision,
    field_count integer DEFAULT 0 NOT NULL,
    analyze_error text,
    role character varying(30) DEFAULT 'data-collection'::character varying NOT NULL,
    pdf_settings jsonb,
    current_version integer DEFAULT 0 NOT NULL,
    reviewer_approved boolean DEFAULT false NOT NULL,
    reviewer_approved_at timestamp(0) without time zone,
    reviewer_approved_by character varying(50),
    note text,
    soft_delete boolean DEFAULT false,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_access_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_access_token (
    id character varying(50) NOT NULL,
    form_standalone_id character varying(50) NOT NULL,
    token_hash character varying(128) NOT NULL,
    recipient character varying(254),
    expires_at timestamp(0) without time zone NOT NULL,
    consumed_at timestamp(0) without time zone,
    ip_address character varying(45),
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL
);


--
-- Name: form_assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_assignment (
    id character varying(50) NOT NULL,
    marketplace_id character varying(50) NOT NULL,
    scope_kind character varying(20) NOT NULL,
    scope_value character varying(100),
    pinned_version integer NOT NULL,
    assigned_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_definition; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_definition (
    id character varying(50) NOT NULL,
    slug character varying(100) NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    version integer DEFAULT 1 NOT NULL,
    fields jsonb NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    soft_delete boolean DEFAULT false,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 10 NOT NULL,
    appearance jsonb,
    approval_required boolean DEFAULT false NOT NULL,
    approver_roles jsonb
);


--
-- Name: form_definition_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_definition_version (
    id character varying(50) NOT NULL,
    form_id character varying(50) NOT NULL,
    version integer NOT NULL,
    schema jsonb NOT NULL,
    catalogs jsonb DEFAULT '{}'::jsonb NOT NULL,
    columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    published_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    published_by character varying(50)
);


--
-- Name: form_engine_translation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_engine_translation (
    id character varying(50) NOT NULL,
    module character varying(100) NOT NULL,
    key character varying(255) NOT NULL,
    lang character varying(5) NOT NULL,
    value text NOT NULL,
    updated_at double precision NOT NULL
);


--
-- Name: form_export_job; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_export_job (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    requested_by character varying(50) NOT NULL,
    format character varying(10) NOT NULL,
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    status character varying(20) DEFAULT 'queued'::character varying NOT NULL,
    row_count integer,
    storage_key character varying(500),
    error_message text,
    requested_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    completed_at timestamp(0) without time zone
);


--
-- Name: form_field_value; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_field_value (
    id character varying(50) NOT NULL,
    response_id character varying(50) NOT NULL,
    record_id character varying(50),
    form_id character varying(50) NOT NULL,
    field_key character varying(100) NOT NULL,
    uid character varying(50),
    code character varying(200),
    value_text text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: form_marketplace; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_marketplace (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    title character varying(200) NOT NULL,
    summary text,
    tags text[] NOT NULL,
    published_version integer NOT NULL,
    published_by character varying(50) NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    ai_quality_score double precision,
    ai_duplicate_of character varying(50),
    ai_gaps_json jsonb DEFAULT '[]'::jsonb NOT NULL,
    ai_workflow_json jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_page; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_page (
    id character varying(50) NOT NULL,
    slug character varying(100) NOT NULL,
    title character varying(200) NOT NULL,
    body text,
    form_standalone_id character varying(50),
    published_at timestamp(0) without time zone,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_pivot_data_source; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_pivot_data_source (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    query_key character varying(120) NOT NULL,
    label character varying(200) NOT NULL,
    view_name character varying(120) NOT NULL,
    columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL
);


--
-- Name: form_pivot_meta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_pivot_meta (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    view_name character varying(120) NOT NULL,
    field_keys jsonb NOT NULL,
    field_types jsonb DEFAULT '{}'::jsonb NOT NULL,
    last_refreshed_at timestamp(0) without time zone,
    refresh_status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    refresh_error text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL
);


--
-- Name: form_placement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_placement (
    id character varying(50) NOT NULL,
    form_standalone_id character varying(50) NOT NULL,
    kind character varying(30) NOT NULL,
    target character varying(200) NOT NULL,
    config_json jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_profile_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_profile_config (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    scope_type character varying(20) NOT NULL,
    scope_id character varying(50) NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    field_overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
    section_overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL
);


--
-- Name: form_response; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_response (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    user_id character varying(50),
    "values" jsonb NOT NULL,
    submitted_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ip_address character varying(45),
    record_id character varying(50),
    record_model character varying(50),
    schema_version integer,
    status character varying(20) DEFAULT 'submitted'::character varying NOT NULL
);


--
-- Name: form_response_amendment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_response_amendment (
    id character varying(50) NOT NULL,
    response_id character varying(50) NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    previous_values jsonb NOT NULL,
    new_values jsonb NOT NULL,
    changed_fields jsonb DEFAULT '[]'::jsonb NOT NULL,
    amended_by character varying(50) NOT NULL,
    amended_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    reason text,
    ip_address character varying(45)
);


--
-- Name: form_schema_draft; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_schema_draft (
    id character varying(50) NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    nl_prompt text NOT NULL,
    diff_json jsonb DEFAULT '{}'::jsonb NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    error text,
    migration_name character varying(200),
    applied_at timestamp(0) without time zone,
    reverted_at timestamp(0) without time zone,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_standalone; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_standalone (
    id character varying(50) NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    description text,
    activation_kind character varying(20) DEFAULT 'always'::character varying NOT NULL,
    activation_value jsonb DEFAULT '{}'::jsonb NOT NULL,
    portal_visible boolean DEFAULT false NOT NULL,
    anonymous_allowed boolean DEFAULT false NOT NULL,
    alert_target_role character varying(100),
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_template; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_template (
    id character varying(50) NOT NULL,
    category_id character varying(50),
    name character varying(200) NOT NULL,
    slug character varying(200) NOT NULL,
    description text,
    fields jsonb DEFAULT '[]'::jsonb NOT NULL,
    catalogs jsonb DEFAULT '{}'::jsonb NOT NULL,
    columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_by character varying(50),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: form_template_category; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.form_template_category (
    id character varying(50) NOT NULL,
    name character varying(150) NOT NULL,
    slug character varying(150) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: generated_report; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.generated_report (
    id character varying(50) NOT NULL,
    template_id character varying(50) NOT NULL,
    job_id character varying(100),
    status character varying(20) NOT NULL,
    params jsonb NOT NULL,
    output character varying(10) NOT NULL,
    engine character varying(20) NOT NULL,
    file_path character varying(500),
    file_size integer,
    page_count integer,
    hash character varying(64),
    signed_at timestamp(3) without time zone,
    signer_user_id character varying(50),
    error_message text,
    requested_by character varying(50) NOT NULL,
    is_local boolean DEFAULT false NOT NULL,
    expires_at timestamp(3) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    template_version_id character varying(50)
);


--
-- Name: indicator; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.indicator (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    code character varying(80) NOT NULL,
    name character varying(150) NOT NULL,
    name_translations jsonb,
    domain character varying(80),
    scale_id character varying(50) NOT NULL,
    status boolean DEFAULT true NOT NULL
);


--
-- Name: indicator_field_binding; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.indicator_field_binding (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    form_definition_id character varying(50) NOT NULL,
    field_name character varying(120) NOT NULL,
    indicator_id character varying(50) NOT NULL,
    scale_id character varying(50) NOT NULL,
    value_map jsonb
);


--
-- Name: internal_message; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.internal_message (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    from_user_id character varying(50) NOT NULL,
    to_user_id character varying(50) NOT NULL,
    subject character varying(200) NOT NULL,
    body text NOT NULL,
    read_at timestamp(0) without time zone,
    favorite boolean DEFAULT false NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL
);


--
-- Name: library; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library (
    id character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    type character varying(50) NOT NULL,
    file_name character varying(255),
    file_size integer,
    file_key character varying(500),
    file_mime character varying(100),
    url text,
    embed_code text,
    category_ct character varying(100),
    tags jsonb,
    quick_link character varying(255),
    status character varying(50) DEFAULT 'draft'::character varying NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    view_count integer DEFAULT 0 NOT NULL,
    download_count integer DEFAULT 0 NOT NULL,
    office_id character varying(50),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL,
    created_by character varying(50) NOT NULL,
    updated_by character varying(50),
    expires_at timestamp(0) without time zone,
    scan_status character varying(50) DEFAULT 'PENDING'::character varying,
    soft_delete boolean DEFAULT false NOT NULL,
    embedding public.vector(1536),
    ai_summary text,
    ai_transcript text,
    file_version integer DEFAULT 1 NOT NULL
);


--
-- Name: library_attachment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_attachment (
    id character varying(50) NOT NULL,
    library_id character varying(50) NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id character varying(50) NOT NULL,
    note text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by character varying(50) NOT NULL
);


--
-- Name: library_chunk; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_chunk (
    id character varying(50) NOT NULL,
    library_id character varying(50) NOT NULL,
    chunk_index integer DEFAULT 0 NOT NULL,
    content text NOT NULL,
    embedding public.vector(1536),
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL
);


--
-- Name: library_favorite; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_favorite (
    id text NOT NULL,
    library_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: library_file_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_file_version (
    id character varying(50) NOT NULL,
    library_id character varying(50) NOT NULL,
    version integer NOT NULL,
    file_key character varying(500) NOT NULL,
    file_name character varying(255) NOT NULL,
    file_size integer NOT NULL,
    file_mime character varying(100) NOT NULL,
    scan_status character varying(50),
    replaced_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    replaced_by character varying(50) NOT NULL
);


--
-- Name: library_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_log (
    id character varying(50) NOT NULL,
    library_id character varying(50) NOT NULL,
    user_id character varying(50),
    ip_address character varying(45),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    action_type character varying(50) NOT NULL,
    metadata jsonb
);


--
-- Name: library_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_progress (
    id character varying(50) NOT NULL,
    library_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    progress_pct integer DEFAULT 0 NOT NULL,
    last_position jsonb,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version integer DEFAULT 0 NOT NULL
);


--
-- Name: library_upload_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.library_upload_session (
    id character varying(50) NOT NULL,
    library_id character varying(50) NOT NULL,
    upload_id character varying(255) NOT NULL,
    file_key character varying(500) NOT NULL,
    file_mime character varying(100) NOT NULL,
    file_size integer NOT NULL,
    part_size integer NOT NULL,
    total_parts integer NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    kind character varying(20) DEFAULT 'create'::character varying NOT NULL,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL
);


--
-- Name: log_deletion_archive; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.log_deletion_archive (
    id character varying(50) NOT NULL,
    model character varying(50) NOT NULL,
    from_date timestamp(3) without time zone NOT NULL,
    to_date timestamp(3) without time zone NOT NULL,
    deleted_count integer DEFAULT 0 NOT NULL,
    archive_key character varying(255) NOT NULL,
    file_name character varying(255) NOT NULL,
    reason text NOT NULL,
    deleted_by_id character varying(50),
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: measurement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.measurement (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    indicator_id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    office_id character varying(50),
    scale_id character varying(50) NOT NULL,
    value_num double precision,
    value_code character varying(40),
    measured_on timestamp(0) without time zone NOT NULL,
    source_response_id character varying(50),
    source_assignment_id character varying(50),
    source_field_name character varying(120) NOT NULL,
    source_form_definition_id character varying(100)
);


--
-- Name: measurement_scale; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.measurement_scale (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    code character varying(40) NOT NULL,
    name character varying(150) NOT NULL,
    name_translations jsonb,
    kind character varying(20) NOT NULL
);


--
-- Name: mv_beneficiary_stats; Type: MATERIALIZED VIEW; Schema: public; Owner: -
--

CREATE MATERIALIZED VIEW public.mv_beneficiary_stats AS
 SELECT office_id,
    count(*) AS total,
    count(*) FILTER (WHERE ((status)::text = 'active'::text)) AS active,
    count(*) FILTER (WHERE ((status)::text = 'inactive'::text)) AS inactive,
    count(*) FILTER (WHERE (created_at >= (now() - '7 days'::interval))) AS new_last_7d
   FROM public.beneficiary
  WHERE (soft_delete = false)
  GROUP BY office_id
  WITH NO DATA;


--
-- Name: office; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.office (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    name character varying(100),
    code character varying(50) NOT NULL,
    icon character varying(50),
    country_ct character varying(50),
    address text,
    region_ct character varying(50),
    city_ct character varying(50),
    gps_coordinates character varying(50),
    phone character varying(100),
    notes text,
    office_dependency_id character varying(100),
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    address_city character varying(100),
    address_country character varying(100),
    address_postal_code character varying(20),
    address_street character varying(200),
    type_id public."OfficeType",
    hours jsonb
);


--
-- Name: mv_office_load; Type: MATERIALIZED VIEW; Schema: public; Owner: -
--

CREATE MATERIALIZED VIEW public.mv_office_load AS
 SELECT o.id AS office_id,
    o.name,
    o.code,
    count(b.id) FILTER (WHERE ((b.soft_delete = false) AND ((b.status)::text = 'active'::text))) AS active_count
   FROM (public.office o
     LEFT JOIN public.beneficiary b ON (((b.office_id)::text = (o.id)::text)))
  WHERE (o.soft_delete = false)
  GROUP BY o.id, o.name, o.code
  WITH NO DATA;


--
-- Name: notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    title character varying(200) NOT NULL,
    body text NOT NULL,
    type integer DEFAULT 1 NOT NULL,
    link character varying(500),
    read boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    read_at timestamp(0) without time zone
);


--
-- Name: office_ai_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.office_ai_settings (
    id character varying(50) NOT NULL,
    office_id character varying(50),
    cap_key character varying(64) NOT NULL,
    enabled boolean NOT NULL,
    updated_by character varying(50) NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: office_center; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.office_center (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    center_id character varying(50) NOT NULL,
    office_id character varying(50) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: passkey_challenge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.passkey_challenge (
    id text NOT NULL,
    user_id character varying(50) NOT NULL,
    challenge character varying(255) NOT NULL,
    type character varying(30) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: passkey_credential; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.passkey_credential (
    id character varying(300) NOT NULL,
    user_id character varying(50) NOT NULL,
    public_key text NOT NULL,
    counter integer DEFAULT 0 NOT NULL,
    transports character varying(200),
    aaguid character varying(50),
    credential_device_type character varying(50),
    credential_backed_up boolean DEFAULT false,
    nickname character varying(100),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_used_at timestamp(0) without time zone
);


--
-- Name: passkey_recovery_request; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.passkey_recovery_request (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    token_hash character varying(255) NOT NULL,
    consumed_at timestamp(3) without time zone,
    expires_at timestamp(3) without time zone NOT NULL,
    ip_address character varying(45),
    user_agent text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: password_reset_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_token (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    token_hash character varying(255) NOT NULL,
    expires_at timestamp(3) without time zone NOT NULL,
    consumed_at timestamp(3) without time zone,
    ip_address character varying(45),
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: pathway; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pathway (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    code character varying(16) NOT NULL,
    name character varying(200) NOT NULL,
    name_translations jsonb,
    description text,
    description_translations jsonb,
    icon character varying(100),
    color character varying(9)
);


--
-- Name: person_account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.person_account (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    email character varying(254) NOT NULL,
    phone character varying(50),
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    last_login_at timestamp(0) without time zone,
    password_changed_at timestamp(0) without time zone,
    soft_delete boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: person_account_magic_link; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.person_account_magic_link (
    id character varying(50) NOT NULL,
    person_account_id character varying(50) NOT NULL,
    token_hash character varying(128) NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    consumed_at timestamp(0) without time zone,
    ip_address character varying(45),
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL
);


--
-- Name: person_account_otp; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.person_account_otp (
    id character varying(50) NOT NULL,
    person_account_id character varying(50) NOT NULL,
    channel character varying(20) DEFAULT 'sms'::character varying NOT NULL,
    code_hash character varying(128) NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    consumed_at timestamp(0) without time zone,
    attempt_count integer DEFAULT 0 NOT NULL,
    destination character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL
);


--
-- Name: pki_certificate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pki_certificate (
    id character varying(50) NOT NULL,
    type character varying(20) NOT NULL,
    common_name character varying(200) NOT NULL,
    certificate text NOT NULL,
    encrypted_private_key text NOT NULL,
    serial_number character varying(100) NOT NULL,
    valid_from timestamp(3) without time zone NOT NULL,
    valid_to timestamp(3) without time zone NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL
);


--
-- Name: portal_assistant_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_assistant_log (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    prompt text NOT NULL,
    response text,
    intent character varying(50),
    feedback character varying(10),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_calendar_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_calendar_event (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    type character varying(20) NOT NULL,
    source character varying(40),
    starts_at timestamp(0) without time zone NOT NULL,
    ends_at timestamp(0) without time zone,
    location character varying(255),
    description text,
    soft_delete boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_certificate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_certificate (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    type character varying(30) NOT NULL,
    issued_by character varying(255),
    dms_id character varying(50),
    issued_at timestamp(0) without time zone,
    soft_delete boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_email_verification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_email_verification (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    token_hash character varying(128) NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    consumed_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_emergency_contact; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_emergency_contact (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    relation character varying(100) NOT NULL,
    phone character varying(50) NOT NULL,
    email character varying(254),
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: portal_faq; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_faq (
    id character varying(50) NOT NULL,
    category_ct character varying(50),
    question text NOT NULL,
    answer text NOT NULL,
    question_translations jsonb,
    answer_translations jsonb,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: portal_invitation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_invitation (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    code_hash character varying(128) NOT NULL,
    email character varying(254) NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    consumed_at timestamp(0) without time zone,
    revoked_at timestamp(0) without time zone,
    created_by_id character varying(50),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_library_favorite; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_library_favorite (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    library_item_id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_library_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_library_item (
    id character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    type character varying(20) NOT NULL,
    category_ct character varying(50),
    description text,
    url character varying(2048),
    dms_id character varying(50),
    visibility character varying(30) DEFAULT 'all_beneficiaries'::character varying NOT NULL,
    office_id character varying(50),
    published_at timestamp(0) without time zone,
    soft_delete boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: portal_notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_notification (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    type character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    body text,
    link character varying(255),
    read_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_password_reset; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_password_reset (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    token_hash character varying(128) NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    consumed_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_support_ticket; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_support_ticket (
    id character varying(50) NOT NULL,
    beneficiary_id character varying(50) NOT NULL,
    number integer NOT NULL,
    subject character varying(255) NOT NULL,
    category_ct character varying(50),
    status character varying(30) DEFAULT 'OPEN'::character varying NOT NULL,
    priority character varying(20) DEFAULT 'MEDIUM'::character varying NOT NULL,
    unread_by_beneficiary boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_support_ticket_message; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portal_support_ticket_message (
    id character varying(50) NOT NULL,
    ticket_id character varying(50) NOT NULL,
    author_type character varying(20) NOT NULL,
    author_id character varying(50),
    author_name character varying(255),
    body text NOT NULL,
    attachments jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: portal_support_ticket_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.portal_support_ticket_number_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: portal_support_ticket_number_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.portal_support_ticket_number_seq OWNED BY public.portal_support_ticket.number;


--
-- Name: push_subscription; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscription (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    endpoint character varying(500) NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent character varying(500),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_success_at timestamp(0) without time zone,
    last_failure_at timestamp(0) without time zone,
    failure_count integer DEFAULT 0 NOT NULL,
    revoked_at timestamp(0) without time zone
);


--
-- Name: refresh_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_token (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    family_id character varying(50) NOT NULL,
    token_hash character varying(128) NOT NULL,
    user_agent character varying(500),
    ip_hash character varying(64),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    revoked_at timestamp(0) without time zone,
    revoked_reason character varying(50),
    replaced_by_hash character varying(128)
);


--
-- Name: report_api_key; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_api_key (
    id character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    key_hash character varying(100) NOT NULL,
    prefix character varying(10) NOT NULL,
    allowed_slugs text[],
    rate_limit integer DEFAULT 60 NOT NULL,
    owner_id character varying(50) NOT NULL,
    last_used_at timestamp(3) without time zone,
    expires_at timestamp(3) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: report_document_import; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_document_import (
    id character varying(50) NOT NULL,
    owner_id character varying(50) NOT NULL,
    status character varying(20) NOT NULL,
    format character varying(20) NOT NULL,
    source_key character varying(500) NOT NULL,
    pdf_key character varying(500),
    job_id character varying(80),
    spec_json jsonb,
    error_message text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision NOT NULL
);


--
-- Name: report_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_settings (
    id character varying(50) NOT NULL,
    pki_org_name character varying(200) DEFAULT 'Gallium-10'::character varying NOT NULL,
    pki_country character varying(2) DEFAULT 'BO'::character varying NOT NULL,
    signer_name_mode character varying(10) DEFAULT 'locked'::character varying NOT NULL,
    default_sign_reason character varying(200),
    cache_ttl_seconds integer DEFAULT 300 NOT NULL,
    job_timeout_ms integer DEFAULT 120000 NOT NULL,
    max_job_retries integer DEFAULT 3 NOT NULL,
    retention_days integer DEFAULT 0 NOT NULL,
    updated_by character varying(50),
    updated_at timestamp(0) without time zone NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: report_signature; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_signature (
    id character varying(50) NOT NULL,
    generated_report_id character varying(50) NOT NULL,
    template_id character varying(50) NOT NULL,
    provider character varying(30) DEFAULT 'native'::character varying NOT NULL,
    submission_id character varying(100),
    submitter_email character varying(200),
    submitter_name character varying(200),
    sign_url text,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    signed_file_path text,
    audit_log_path text,
    signed_hash character varying(64),
    submission_log jsonb,
    error_message text,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL,
    completed_at timestamp(3) without time zone,
    signer_user_id character varying(50)
);


--
-- Name: report_subscription; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_subscription (
    id character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    template_id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    cron_expr character varying(100) NOT NULL,
    timezone character varying(50) DEFAULT 'America/La_Paz'::character varying NOT NULL,
    params jsonb NOT NULL,
    delivery jsonb NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    run_as_service boolean DEFAULT false NOT NULL,
    starts_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp(3) without time zone,
    last_run_at timestamp(3) without time zone,
    next_run_at timestamp(3) without time zone,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: report_template_v2; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_template_v2 (
    id character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    description text,
    slug character varying(100) NOT NULL,
    category character varying(50) NOT NULL,
    tags text[],
    version character varying(20) DEFAULT '1.0'::character varying NOT NULL,
    is_public boolean DEFAULT false NOT NULL,
    is_published boolean DEFAULT false NOT NULL,
    requires_signature boolean DEFAULT false NOT NULL,
    signature_reason character varying(200),
    engine character varying(20) DEFAULT 'auto'::character varying NOT NULL,
    canvas_json jsonb NOT NULL,
    datasources jsonb NOT NULL,
    parameters jsonb NOT NULL,
    public_config jsonb,
    thumbnail character varying(500),
    folder_id character varying(50),
    owner_id character varying(50) NOT NULL,
    soft_delete boolean DEFAULT false,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at double precision NOT NULL,
    lifecycle_status character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    source_template_id character varying(50),
    source_version character varying(20),
    source_updated_at double precision,
    verify_mode character varying(20) DEFAULT 'preview'::character varying NOT NULL,
    requires_docuseal_signature boolean DEFAULT false NOT NULL,
    published_version_id character varying(50),
    requires_interactive_signature boolean DEFAULT false NOT NULL
);


--
-- Name: report_template_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_template_version (
    id character varying(50) NOT NULL,
    template_id character varying(50) NOT NULL,
    version character varying(20) NOT NULL,
    canvas_json jsonb NOT NULL,
    changelog text,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    datasources jsonb,
    parameters jsonb,
    engine character varying(20),
    requires_signature boolean,
    requires_docuseal_signature boolean,
    signature_reason character varying(200),
    verify_mode character varying(20)
);


--
-- Name: retention_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.retention_audit_log (
    id character varying(50) NOT NULL,
    policy_id character varying(50) NOT NULL,
    deleted_count integer DEFAULT 0 NOT NULL,
    threshold_at timestamp(3) without time zone NOT NULL,
    ran_at timestamp(3) without time zone DEFAULT now() NOT NULL
);


--
-- Name: retention_policy; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.retention_policy (
    id character varying(50) NOT NULL,
    model character varying(100) NOT NULL,
    label character varying(200) NOT NULL,
    days integer NOT NULL,
    action character varying(20) DEFAULT 'delete'::character varying NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_by character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL,
    CONSTRAINT retention_policy_days_check CHECK ((days > 0))
);


--
-- Name: revoked_certificate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.revoked_certificate (
    id character varying(50) NOT NULL,
    serial_number character varying(100) NOT NULL,
    revoked_at timestamp(3) without time zone NOT NULL,
    reason character varying(200) NOT NULL
);


--
-- Name: role; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role (
    id character varying(50) NOT NULL,
    updated_at double precision DEFAULT 10 NOT NULL,
    name character varying(100) NOT NULL,
    soft_delete boolean DEFAULT false,
    status boolean DEFAULT false,
    office_type jsonb
);


--
-- Name: role_mapping; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_mapping (
    id character varying(50) NOT NULL,
    updated_at double precision DEFAULT 10 NOT NULL,
    role_id character varying(50),
    user_id character varying(50),
    soft_delete boolean DEFAULT false,
    status boolean DEFAULT false
);


--
-- Name: scale_option; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scale_option (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    scale_id character varying(50) NOT NULL,
    code character varying(40) NOT NULL,
    label character varying(150) NOT NULL,
    label_translations jsonb,
    rank double precision,
    is_na boolean DEFAULT false NOT NULL,
    sort_order integer NOT NULL
);


--
-- Name: search_index; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_index (
    id character varying(50) NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id character varying(50) NOT NULL,
    content text NOT NULL,
    embedding public.vector(1536),
    office_id character varying(50),
    created_at timestamp(0) without time zone DEFAULT now() NOT NULL,
    updated_at double precision DEFAULT 0 NOT NULL
);


--
-- Name: service; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    code character varying(16) NOT NULL,
    name character varying(200) NOT NULL,
    name_translations jsonb,
    description text,
    description_translations jsonb,
    icon character varying(100),
    color character varying(9)
);


--
-- Name: service_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_activity (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    service_id character varying(50) NOT NULL,
    activity_id character varying(50) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: service_required_doc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_required_doc (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    soft_delete boolean DEFAULT false NOT NULL,
    status boolean DEFAULT true NOT NULL,
    service_id character varying(50) NOT NULL,
    dms_def_id character varying(50) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    id character varying(50) NOT NULL,
    family_id character varying(50) NOT NULL,
    user_id character varying(50),
    beneficiary_id character varying(50),
    kind public."SessionKind" NOT NULL,
    user_agent character varying(500),
    ip_hash character varying(64),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_seen_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp(0) without time zone NOT NULL,
    revoked_at timestamp(0) without time zone,
    revoked_reason character varying(50)
);


--
-- Name: signature_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.signature_audit_log (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    generated_report_id character varying(50) NOT NULL,
    document_hash character varying(64) NOT NULL,
    certificate_serial character varying(100) NOT NULL,
    signed_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reason character varying(200) NOT NULL
);


--
-- Name: subscription_execution; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscription_execution (
    id character varying(50) NOT NULL,
    subscription_id character varying(50) NOT NULL,
    status character varying(20) NOT NULL,
    generated_id character varying(50),
    error_message text,
    executed_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: sync_conflict; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_conflict (
    id character varying(50) NOT NULL,
    op_id character varying(50) NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id character varying(50) NOT NULL,
    field character varying(100) NOT NULL,
    base_value jsonb,
    current_value jsonb,
    proposed_value jsonb,
    author_id character varying(50) NOT NULL,
    detected_at timestamp(3) without time zone DEFAULT now() NOT NULL,
    resolved_at timestamp(3) without time zone,
    resolution character varying(20)
);


--
-- Name: sync_op_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_op_log (
    op_id character varying(50) NOT NULL,
    entity_type character varying(50) NOT NULL,
    entity_id character varying(50) NOT NULL,
    kind character varying(10) NOT NULL,
    author_id character varying(50) NOT NULL,
    device_id character varying(80),
    applied_at timestamp(3) without time zone DEFAULT now() NOT NULL,
    result character varying(20) NOT NULL,
    result_version integer,
    app_version character varying(20),
    client_meta jsonb
);


--
-- Name: sync_telemetry_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_telemetry_event (
    id bigint NOT NULL,
    user_id character varying(50),
    device_id character varying(80),
    app_version character varying(20),
    event character varying(50) NOT NULL,
    entity_type character varying(50),
    latency_ms integer,
    value_num bigint,
    value_str character varying(200),
    metadata jsonb,
    occurred_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: sync_telemetry_event_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sync_telemetry_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sync_telemetry_event_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sync_telemetry_event_id_seq OWNED BY public.sync_telemetry_event.id;


--
-- Name: system_browser_view; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_browser_view (
    id character varying(50) NOT NULL,
    module_id character varying(100) NOT NULL,
    role character varying(50),
    priority integer DEFAULT 0 NOT NULL,
    name character varying(100) NOT NULL,
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort jsonb,
    hidden_columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_locked boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: system_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_log (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    user_id character varying(50),
    ip_address character varying(45),
    method character varying(10),
    endpoint character varying(255),
    status_code integer,
    response_time integer,
    action_type character varying(100) DEFAULT 'API_REQUEST'::character varying,
    error_message text,
    is_archived boolean DEFAULT false NOT NULL
);


--
-- Name: system_setting; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_setting (
    key character varying(64) NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_by character varying(50) NOT NULL
);


--
-- Name: translation_change; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_change (
    id character varying(50) NOT NULL,
    key_id character varying(50),
    language_id character varying(50),
    previous_value text,
    new_value text,
    changed_by character varying(50) NOT NULL,
    change_type public."ChangeType" NOT NULL,
    version_id character varying(50),
    metadata jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: translation_key; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_key (
    id character varying(50) NOT NULL,
    key_path character varying(500) NOT NULL,
    code character varying(255) NOT NULL,
    description text,
    is_orphaned boolean DEFAULT false NOT NULL,
    metadata jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL
);


--
-- Name: translation_language; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_language (
    id character varying(50) NOT NULL,
    code character varying(5) NOT NULL,
    name character varying(100) NOT NULL,
    flag character varying(10),
    is_base boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL
);


--
-- Name: translation_module_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_module_settings (
    id character varying(20) DEFAULT 'singleton'::character varying NOT NULL,
    app_context text,
    ai_model character varying(64) DEFAULT 'claude-sonnet-4-20250514'::character varying NOT NULL,
    app_preview_url character varying(500),
    preview_query_param character varying(50) DEFAULT '?locale='::character varying NOT NULL,
    bootstrap_completed boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL
);


--
-- Name: translation_notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_notification (
    id character varying(50) NOT NULL,
    type public."TranslationNotificationType" NOT NULL,
    message text NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    metadata jsonb,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: translation_value; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_value (
    id character varying(50) NOT NULL,
    key_id character varying(50) NOT NULL,
    language_id character varying(50) NOT NULL,
    value text NOT NULL,
    status public."TranslationValueStatus" DEFAULT 'DRAFT'::public."TranslationValueStatus" NOT NULL,
    is_ai_generated boolean DEFAULT false NOT NULL,
    ai_confidence double precision,
    ai_model character varying(64),
    needs_review boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone NOT NULL
);


--
-- Name: translation_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.translation_version (
    id character varying(50) NOT NULL,
    version_number integer NOT NULL,
    label character varying(255),
    status public."VersionStatus" DEFAULT 'DRAFT'::public."VersionStatus" NOT NULL,
    published_at timestamp(0) without time zone,
    published_by character varying(50),
    snapshot_data jsonb NOT NULL,
    diff_summary jsonb,
    sync_status public."VersionSyncStatus" DEFAULT 'PENDING'::public."VersionSyncStatus" NOT NULL,
    sync_error text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: translation_version_version_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.translation_version_version_number_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: translation_version_version_number_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.translation_version_version_number_seq OWNED BY public.translation_version.version_number;


--
-- Name: unified_application_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.unified_application_log (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    user_id character varying(50),
    ip_address character varying(50),
    module character varying(100) NOT NULL,
    action_type character varying(100) NOT NULL,
    metadata jsonb,
    level character varying(10) DEFAULT 'info'::character varying
);


--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at double precision DEFAULT 10 NOT NULL,
    first_name character varying(100),
    last_name character varying(100),
    address text,
    phone character varying(150),
    birth_date date,
    username character varying(100),
    password character varying(255),
    email character varying(100),
    email_verified boolean DEFAULT false,
    verification_token character varying(100),
    verification_token_expires_at timestamp(3) without time zone,
    profile_image character varying(255),
    status character varying(100),
    soft_delete boolean DEFAULT false,
    object_field jsonb,
    passkey_recovery_codes_hash text[],
    passkey_recovery_generated_at timestamp(3) without time zone,
    first_login_completed_at timestamp(3) without time zone,
    password_changed_at timestamp(3) without time zone
);


--
-- Name: user_ai_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_ai_settings (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    api_key_enc text,
    base_url character varying(500),
    model character varying(100),
    embedding_model character varying(100),
    features_enabled jsonb DEFAULT '{}'::jsonb NOT NULL,
    feedback_opt_in boolean DEFAULT true NOT NULL,
    memory_opt_in boolean DEFAULT false NOT NULL,
    history_opt_in boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: user_browser_preset; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_browser_preset (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    module_id character varying(100) NOT NULL,
    name character varying(100) NOT NULL,
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort jsonb,
    hidden_columns jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    auto_refresh character varying(10),
    density character varying(20),
    page_size integer,
    scroll_mode character varying(20),
    view_mode character varying(20)
);


--
-- Name: user_certificate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_certificate (
    id character varying(50) NOT NULL,
    user_id character varying(50) NOT NULL,
    certificate text NOT NULL,
    p12_bundle bytea NOT NULL,
    serial_number character varying(100) NOT NULL,
    valid_from timestamp(3) without time zone NOT NULL,
    valid_to timestamp(3) without time zone NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    revoked_at timestamp(3) without time zone,
    revocation_reason character varying(200)
);


--
-- Name: user_configuration; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_configuration (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    user_id character varying(50) NOT NULL,
    type character varying(200),
    object character varying(200),
    sub_id character varying(100),
    param_a character varying(100),
    param_b character varying(200),
    param_c character varying(100),
    array_field jsonb,
    object_field jsonb,
    text_field text
);


--
-- Name: user_invitation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_invitation (
    id character varying(50) NOT NULL,
    inviter_id character varying(50) NOT NULL,
    email character varying(254) NOT NULL,
    token_hash character varying(255) NOT NULL,
    role_id character varying(50),
    office_id character varying(50),
    expires_at timestamp(3) without time zone NOT NULL,
    consumed_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: user_login_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_login_log (
    id character varying(50) NOT NULL,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    user_id character varying(50) NOT NULL,
    ip character varying(50) NOT NULL,
    host_info text,
    auth_type character varying(50),
    platform text,
    location character varying(150),
    jti character varying(64),
    session_end timestamp(0) without time zone,
    session_duration integer,
    terminated_by text,
    warning_read boolean DEFAULT false,
    status character varying(50) DEFAULT 'ACTIVE'::character varying,
    action_type character varying(100) DEFAULT 'LOGIN'::character varying,
    is_archived boolean DEFAULT false NOT NULL,
    deleted_at timestamp(3) without time zone
);


--
-- Name: user_office; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_office (
    id character varying(50) NOT NULL,
    updated_at double precision DEFAULT 10 NOT NULL,
    user_id character varying(50),
    office_id character varying(50),
    soft_delete boolean DEFAULT false,
    status boolean DEFAULT false
);


--
-- Name: user_theme_preference; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_theme_preference (
    user_id character varying(50) NOT NULL,
    mode character varying(10) DEFAULT 'system'::character varying NOT NULL,
    office_id character varying(50)
);


--
-- Name: casbin_rule id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.casbin_rule ALTER COLUMN id SET DEFAULT nextval('public.casbin_rule_id_seq'::regclass);


--
-- Name: portal_support_ticket number; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_support_ticket ALTER COLUMN number SET DEFAULT nextval('public.portal_support_ticket_number_seq'::regclass);


--
-- Name: sync_telemetry_event id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_telemetry_event ALTER COLUMN id SET DEFAULT nextval('public.sync_telemetry_event_id_seq'::regclass);


--
-- Name: translation_version version_number; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_version ALTER COLUMN version_number SET DEFAULT nextval('public.translation_version_version_number_seq'::regclass);


--
-- Name: activity_event activity_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event
    ADD CONSTRAINT activity_event_pkey PRIMARY KEY (id);


--
-- Name: activity_event_specialist activity_event_specialist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event_specialist
    ADD CONSTRAINT activity_event_specialist_pkey PRIMARY KEY (id);


--
-- Name: activity activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity
    ADD CONSTRAINT activity_pkey PRIMARY KEY (id);


--
-- Name: address_book address_book_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address_book
    ADD CONSTRAINT address_book_pkey PRIMARY KEY (id);


--
-- Name: address_book_relationship address_book_relationship_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address_book_relationship
    ADD CONSTRAINT address_book_relationship_pkey PRIMARY KEY (id);


--
-- Name: address_book_saved_search address_book_saved_search_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address_book_saved_search
    ADD CONSTRAINT address_book_saved_search_pkey PRIMARY KEY (id);


--
-- Name: ai_capability ai_capability_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_capability
    ADD CONSTRAINT ai_capability_pkey PRIMARY KEY (key);


--
-- Name: ai_eval ai_eval_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_eval
    ADD CONSTRAINT ai_eval_pkey PRIMARY KEY (id);


--
-- Name: ai_prompt_log ai_prompt_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_prompt_log
    ADD CONSTRAINT ai_prompt_log_pkey PRIMARY KEY (id);


--
-- Name: alert alert_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert
    ADD CONSTRAINT alert_pkey PRIMARY KEY (id);


--
-- Name: alert_recipient alert_recipient_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_recipient
    ADD CONSTRAINT alert_recipient_pkey PRIMARY KEY (id);


--
-- Name: alert_template alert_template_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_template
    ADD CONSTRAINT alert_template_pkey PRIMARY KEY (id);


--
-- Name: alert_user alert_user_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_user
    ADD CONSTRAINT alert_user_pkey PRIMARY KEY (id);


--
-- Name: anonymizer_log anonymizer_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anonymizer_log
    ADD CONSTRAINT anonymizer_log_pkey PRIMARY KEY (id);


--
-- Name: anonymizer_preset anonymizer_preset_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anonymizer_preset
    ADD CONSTRAINT anonymizer_preset_pkey PRIMARY KEY (id);


--
-- Name: audit_access_log audit_access_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_access_log
    ADD CONSTRAINT audit_access_log_pkey PRIMARY KEY (id);


--
-- Name: beneficiary_contact beneficiary_contact_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_contact
    ADD CONSTRAINT beneficiary_contact_pkey PRIMARY KEY (id);


--
-- Name: beneficiary_form_assignment beneficiary_form_assignment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_form_assignment
    ADD CONSTRAINT beneficiary_form_assignment_pkey PRIMARY KEY (id);


--
-- Name: beneficiary_note beneficiary_note_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_note
    ADD CONSTRAINT beneficiary_note_pkey PRIMARY KEY (id);


--
-- Name: beneficiary beneficiary_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary
    ADD CONSTRAINT beneficiary_pkey PRIMARY KEY (id);


--
-- Name: broadcast_recipient broadcast_recipient_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.broadcast_recipient
    ADD CONSTRAINT broadcast_recipient_pkey PRIMARY KEY (id);


--
-- Name: broadcasting broadcasting_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.broadcasting
    ADD CONSTRAINT broadcasting_pkey PRIMARY KEY (id);


--
-- Name: bug_report_analytics_cache bug_report_analytics_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_analytics_cache
    ADD CONSTRAINT bug_report_analytics_cache_pkey PRIMARY KEY (id);


--
-- Name: bug_report_assignment bug_report_assignment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_assignment
    ADD CONSTRAINT bug_report_assignment_pkey PRIMARY KEY (id);


--
-- Name: bug_report_comment bug_report_comment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_comment
    ADD CONSTRAINT bug_report_comment_pkey PRIMARY KEY (id);


--
-- Name: bug_report_history bug_report_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_history
    ADD CONSTRAINT bug_report_history_pkey PRIMARY KEY (id);


--
-- Name: bug_report bug_report_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report
    ADD CONSTRAINT bug_report_pkey PRIMARY KEY (id);


--
-- Name: casbin_rule casbin_rule_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.casbin_rule
    ADD CONSTRAINT casbin_rule_pkey PRIMARY KEY (id);


--
-- Name: catalog_dependency catalog_dependency_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_dependency
    ADD CONSTRAINT catalog_dependency_pkey PRIMARY KEY (id);


--
-- Name: catalog_item catalog_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_item
    ADD CONSTRAINT catalog_item_pkey PRIMARY KEY (id);


--
-- Name: catalog catalog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog
    ADD CONSTRAINT catalog_pkey PRIMARY KEY (id);


--
-- Name: center_enrollment center_enrollment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_enrollment
    ADD CONSTRAINT center_enrollment_pkey PRIMARY KEY (id);


--
-- Name: center center_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center
    ADD CONSTRAINT center_pkey PRIMARY KEY (id);


--
-- Name: center_required_doc center_required_doc_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_required_doc
    ADD CONSTRAINT center_required_doc_pkey PRIMARY KEY (id);


--
-- Name: center_service center_service_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_service
    ADD CONSTRAINT center_service_pkey PRIMARY KEY (id);


--
-- Name: comms_log comms_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comms_log
    ADD CONSTRAINT comms_log_pkey PRIMARY KEY (id);


--
-- Name: consent_acceptance consent_acceptance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_acceptance
    ADD CONSTRAINT consent_acceptance_pkey PRIMARY KEY (id);


--
-- Name: consent_agreement consent_agreement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_agreement
    ADD CONSTRAINT consent_agreement_pkey PRIMARY KEY (id);


--
-- Name: consent_translation consent_translation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_translation
    ADD CONSTRAINT consent_translation_pkey PRIMARY KEY (id);


--
-- Name: custom_query_definition custom_query_definition_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_query_definition
    ADD CONSTRAINT custom_query_definition_pkey PRIMARY KEY (id);


--
-- Name: dashboard dashboard_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dashboard
    ADD CONSTRAINT dashboard_pkey PRIMARY KEY (id);


--
-- Name: data_import_batch data_import_batch_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_import_batch
    ADD CONSTRAINT data_import_batch_pkey PRIMARY KEY (id);


--
-- Name: data_import_row data_import_row_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_import_row
    ADD CONSTRAINT data_import_row_pkey PRIMARY KEY (id);


--
-- Name: data_import_template data_import_template_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_import_template
    ADD CONSTRAINT data_import_template_pkey PRIMARY KEY (id);


--
-- Name: dms_chunk dms_chunk_doc_chunk_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_chunk
    ADD CONSTRAINT dms_chunk_doc_chunk_uq UNIQUE (document_id, chunk_index);


--
-- Name: dms_chunk dms_chunk_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_chunk
    ADD CONSTRAINT dms_chunk_pkey PRIMARY KEY (id);


--
-- Name: dms_def dms_def_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_def
    ADD CONSTRAINT dms_def_pkey PRIMARY KEY (id);


--
-- Name: dms_log dms_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_log
    ADD CONSTRAINT dms_log_pkey PRIMARY KEY (id);


--
-- Name: dms dms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms
    ADD CONSTRAINT dms_pkey PRIMARY KEY (id);


--
-- Name: dms_version dms_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_version
    ADD CONSTRAINT dms_version_pkey PRIMARY KEY (id);


--
-- Name: donation_item donation_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donation_item
    ADD CONSTRAINT donation_item_pkey PRIMARY KEY (id);


--
-- Name: donation_line donation_line_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donation_line
    ADD CONSTRAINT donation_line_pkey PRIMARY KEY (id);


--
-- Name: donation donation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donation
    ADD CONSTRAINT donation_pkey PRIMARY KEY (id);


--
-- Name: engagement engagement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.engagement
    ADD CONSTRAINT engagement_pkey PRIMARY KEY (id);


--
-- Name: enrollment_note enrollment_note_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_note
    ADD CONSTRAINT enrollment_note_pkey PRIMARY KEY (id);


--
-- Name: entity_audit_log entity_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entity_audit_log
    ADD CONSTRAINT entity_audit_log_pkey PRIMARY KEY (id);


--
-- Name: entity_version_log entity_version_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entity_version_log
    ADD CONSTRAINT entity_version_log_pkey PRIMARY KEY (id);


--
-- Name: fe_component fe_component_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_component
    ADD CONSTRAINT fe_component_pkey PRIMARY KEY (id);


--
-- Name: fe_form_version fe_form_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_form_version
    ADD CONSTRAINT fe_form_version_pkey PRIMARY KEY (id);


--
-- Name: fe_project fe_project_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_project
    ADD CONSTRAINT fe_project_pkey PRIMARY KEY (id);


--
-- Name: fe_service_form fe_service_form_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_service_form
    ADD CONSTRAINT fe_service_form_pkey PRIMARY KEY (service_id, form_id);


--
-- Name: fe_service fe_service_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_service
    ADD CONSTRAINT fe_service_pkey PRIMARY KEY (id);


--
-- Name: fe_undo_log fe_undo_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_undo_log
    ADD CONSTRAINT fe_undo_log_pkey PRIMARY KEY (id);


--
-- Name: fe_workbench_form fe_workbench_form_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_workbench_form
    ADD CONSTRAINT fe_workbench_form_pkey PRIMARY KEY (id);


--
-- Name: form_access_token form_access_token_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_access_token
    ADD CONSTRAINT form_access_token_pkey PRIMARY KEY (id);


--
-- Name: form_assignment form_assignment_marketplace_id_scope_kind_scope_value_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_assignment
    ADD CONSTRAINT form_assignment_marketplace_id_scope_kind_scope_value_key UNIQUE (marketplace_id, scope_kind, scope_value);


--
-- Name: form_assignment form_assignment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_assignment
    ADD CONSTRAINT form_assignment_pkey PRIMARY KEY (id);


--
-- Name: form_definition form_definition_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_definition
    ADD CONSTRAINT form_definition_pkey PRIMARY KEY (id);


--
-- Name: form_definition_version form_definition_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_definition_version
    ADD CONSTRAINT form_definition_version_pkey PRIMARY KEY (id);


--
-- Name: form_engine_translation form_engine_translation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_engine_translation
    ADD CONSTRAINT form_engine_translation_pkey PRIMARY KEY (id);


--
-- Name: form_export_job form_export_job_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_export_job
    ADD CONSTRAINT form_export_job_pkey PRIMARY KEY (id);


--
-- Name: form_field_value form_field_value_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_field_value
    ADD CONSTRAINT form_field_value_pkey PRIMARY KEY (id);


--
-- Name: form_marketplace form_marketplace_form_definition_id_published_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_marketplace
    ADD CONSTRAINT form_marketplace_form_definition_id_published_version_key UNIQUE (form_definition_id, published_version);


--
-- Name: form_marketplace form_marketplace_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_marketplace
    ADD CONSTRAINT form_marketplace_pkey PRIMARY KEY (id);


--
-- Name: form_page form_page_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_page
    ADD CONSTRAINT form_page_pkey PRIMARY KEY (id);


--
-- Name: form_page form_page_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_page
    ADD CONSTRAINT form_page_slug_key UNIQUE (slug);


--
-- Name: form_pivot_data_source form_pivot_data_source_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_pivot_data_source
    ADD CONSTRAINT form_pivot_data_source_pkey PRIMARY KEY (id);


--
-- Name: form_pivot_meta form_pivot_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_pivot_meta
    ADD CONSTRAINT form_pivot_meta_pkey PRIMARY KEY (id);


--
-- Name: form_placement form_placement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_placement
    ADD CONSTRAINT form_placement_pkey PRIMARY KEY (id);


--
-- Name: form_profile_config form_profile_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_profile_config
    ADD CONSTRAINT form_profile_config_pkey PRIMARY KEY (id);


--
-- Name: form_response_amendment form_response_amendment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_response_amendment
    ADD CONSTRAINT form_response_amendment_pkey PRIMARY KEY (id);


--
-- Name: form_response form_response_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_response
    ADD CONSTRAINT form_response_pkey PRIMARY KEY (id);


--
-- Name: form_schema_draft form_schema_draft_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_schema_draft
    ADD CONSTRAINT form_schema_draft_pkey PRIMARY KEY (id);


--
-- Name: form_standalone form_standalone_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_standalone
    ADD CONSTRAINT form_standalone_pkey PRIMARY KEY (id);


--
-- Name: form_template_category form_template_category_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_template_category
    ADD CONSTRAINT form_template_category_pkey PRIMARY KEY (id);


--
-- Name: form_template form_template_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_template
    ADD CONSTRAINT form_template_pkey PRIMARY KEY (id);


--
-- Name: generated_report generated_report_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_report
    ADD CONSTRAINT generated_report_pkey PRIMARY KEY (id);


--
-- Name: indicator_field_binding indicator_field_binding_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicator_field_binding
    ADD CONSTRAINT indicator_field_binding_pkey PRIMARY KEY (id);


--
-- Name: indicator indicator_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicator
    ADD CONSTRAINT indicator_pkey PRIMARY KEY (id);


--
-- Name: internal_message internal_message_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_message
    ADD CONSTRAINT internal_message_pkey PRIMARY KEY (id);


--
-- Name: library_attachment library_attachment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_attachment
    ADD CONSTRAINT library_attachment_pkey PRIMARY KEY (id);


--
-- Name: library_chunk library_chunk_lib_chunk_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_chunk
    ADD CONSTRAINT library_chunk_lib_chunk_uq UNIQUE (library_id, chunk_index);


--
-- Name: library_chunk library_chunk_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_chunk
    ADD CONSTRAINT library_chunk_pkey PRIMARY KEY (id);


--
-- Name: library_favorite library_favorite_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_favorite
    ADD CONSTRAINT library_favorite_pkey PRIMARY KEY (id);


--
-- Name: library_file_version library_file_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_file_version
    ADD CONSTRAINT library_file_version_pkey PRIMARY KEY (id);


--
-- Name: library_log library_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_log
    ADD CONSTRAINT library_log_pkey PRIMARY KEY (id);


--
-- Name: library library_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library
    ADD CONSTRAINT library_pkey PRIMARY KEY (id);


--
-- Name: library_progress library_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_progress
    ADD CONSTRAINT library_progress_pkey PRIMARY KEY (id);


--
-- Name: library_upload_session library_upload_session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_upload_session
    ADD CONSTRAINT library_upload_session_pkey PRIMARY KEY (id);


--
-- Name: log_deletion_archive log_deletion_archive_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.log_deletion_archive
    ADD CONSTRAINT log_deletion_archive_pkey PRIMARY KEY (id);


--
-- Name: measurement measurement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.measurement
    ADD CONSTRAINT measurement_pkey PRIMARY KEY (id);


--
-- Name: measurement_scale measurement_scale_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.measurement_scale
    ADD CONSTRAINT measurement_scale_pkey PRIMARY KEY (id);


--
-- Name: notification notification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_pkey PRIMARY KEY (id);


--
-- Name: office_ai_settings office_ai_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_ai_settings
    ADD CONSTRAINT office_ai_settings_pkey PRIMARY KEY (id);


--
-- Name: office_center office_center_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_center
    ADD CONSTRAINT office_center_pkey PRIMARY KEY (id);


--
-- Name: office office_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office
    ADD CONSTRAINT office_pkey PRIMARY KEY (id);


--
-- Name: passkey_challenge passkey_challenge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passkey_challenge
    ADD CONSTRAINT passkey_challenge_pkey PRIMARY KEY (id);


--
-- Name: passkey_credential passkey_credential_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passkey_credential
    ADD CONSTRAINT passkey_credential_pkey PRIMARY KEY (id);


--
-- Name: passkey_recovery_request passkey_recovery_request_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passkey_recovery_request
    ADD CONSTRAINT passkey_recovery_request_pkey PRIMARY KEY (id);


--
-- Name: password_reset_token password_reset_token_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT password_reset_token_pkey PRIMARY KEY (id);


--
-- Name: pathway pathway_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pathway
    ADD CONSTRAINT pathway_pkey PRIMARY KEY (id);


--
-- Name: person_account person_account_beneficiary_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account
    ADD CONSTRAINT person_account_beneficiary_id_key UNIQUE (beneficiary_id);


--
-- Name: person_account_magic_link person_account_magic_link_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account_magic_link
    ADD CONSTRAINT person_account_magic_link_pkey PRIMARY KEY (id);


--
-- Name: person_account_otp person_account_otp_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account_otp
    ADD CONSTRAINT person_account_otp_pkey PRIMARY KEY (id);


--
-- Name: person_account person_account_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account
    ADD CONSTRAINT person_account_pkey PRIMARY KEY (id);


--
-- Name: pki_certificate pki_certificate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pki_certificate
    ADD CONSTRAINT pki_certificate_pkey PRIMARY KEY (id);


--
-- Name: portal_assistant_log portal_assistant_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_assistant_log
    ADD CONSTRAINT portal_assistant_log_pkey PRIMARY KEY (id);


--
-- Name: portal_calendar_event portal_calendar_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_calendar_event
    ADD CONSTRAINT portal_calendar_event_pkey PRIMARY KEY (id);


--
-- Name: portal_certificate portal_certificate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_certificate
    ADD CONSTRAINT portal_certificate_pkey PRIMARY KEY (id);


--
-- Name: portal_email_verification portal_email_verification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_email_verification
    ADD CONSTRAINT portal_email_verification_pkey PRIMARY KEY (id);


--
-- Name: portal_emergency_contact portal_emergency_contact_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_emergency_contact
    ADD CONSTRAINT portal_emergency_contact_pkey PRIMARY KEY (id);


--
-- Name: portal_faq portal_faq_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_faq
    ADD CONSTRAINT portal_faq_pkey PRIMARY KEY (id);


--
-- Name: portal_invitation portal_invitation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_invitation
    ADD CONSTRAINT portal_invitation_pkey PRIMARY KEY (id);


--
-- Name: portal_library_favorite portal_library_favorite_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_library_favorite
    ADD CONSTRAINT portal_library_favorite_pkey PRIMARY KEY (id);


--
-- Name: portal_library_item portal_library_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_library_item
    ADD CONSTRAINT portal_library_item_pkey PRIMARY KEY (id);


--
-- Name: portal_notification portal_notification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_notification
    ADD CONSTRAINT portal_notification_pkey PRIMARY KEY (id);


--
-- Name: portal_password_reset portal_password_reset_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_password_reset
    ADD CONSTRAINT portal_password_reset_pkey PRIMARY KEY (id);


--
-- Name: portal_support_ticket_message portal_support_ticket_message_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_support_ticket_message
    ADD CONSTRAINT portal_support_ticket_message_pkey PRIMARY KEY (id);


--
-- Name: portal_support_ticket portal_support_ticket_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_support_ticket
    ADD CONSTRAINT portal_support_ticket_pkey PRIMARY KEY (id);


--
-- Name: push_subscription push_subscription_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscription
    ADD CONSTRAINT push_subscription_pkey PRIMARY KEY (id);


--
-- Name: refresh_token refresh_token_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_token
    ADD CONSTRAINT refresh_token_pkey PRIMARY KEY (id);


--
-- Name: report_api_key report_api_key_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_api_key
    ADD CONSTRAINT report_api_key_pkey PRIMARY KEY (id);


--
-- Name: report_document_import report_document_import_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_document_import
    ADD CONSTRAINT report_document_import_pkey PRIMARY KEY (id);


--
-- Name: report_settings report_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_settings
    ADD CONSTRAINT report_settings_pkey PRIMARY KEY (id);


--
-- Name: report_signature report_signature_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_signature
    ADD CONSTRAINT report_signature_pkey PRIMARY KEY (id);


--
-- Name: report_subscription report_subscription_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_subscription
    ADD CONSTRAINT report_subscription_pkey PRIMARY KEY (id);


--
-- Name: report_template_v2 report_template_v2_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_template_v2
    ADD CONSTRAINT report_template_v2_pkey PRIMARY KEY (id);


--
-- Name: report_template_version report_template_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_template_version
    ADD CONSTRAINT report_template_version_pkey PRIMARY KEY (id);


--
-- Name: retention_audit_log retention_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.retention_audit_log
    ADD CONSTRAINT retention_audit_log_pkey PRIMARY KEY (id);


--
-- Name: retention_policy retention_policy_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.retention_policy
    ADD CONSTRAINT retention_policy_pkey PRIMARY KEY (id);


--
-- Name: revoked_certificate revoked_certificate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.revoked_certificate
    ADD CONSTRAINT revoked_certificate_pkey PRIMARY KEY (id);


--
-- Name: role_mapping role_mapping_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping
    ADD CONSTRAINT role_mapping_pkey PRIMARY KEY (id);


--
-- Name: role role_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role
    ADD CONSTRAINT role_pkey PRIMARY KEY (id);


--
-- Name: scale_option scale_option_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scale_option
    ADD CONSTRAINT scale_option_pkey PRIMARY KEY (id);


--
-- Name: search_index search_index_entity_uq; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_index
    ADD CONSTRAINT search_index_entity_uq UNIQUE (entity_type, entity_id);


--
-- Name: search_index search_index_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_index
    ADD CONSTRAINT search_index_pkey PRIMARY KEY (id);


--
-- Name: service_activity service_activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_activity
    ADD CONSTRAINT service_activity_pkey PRIMARY KEY (id);


--
-- Name: service service_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service
    ADD CONSTRAINT service_pkey PRIMARY KEY (id);


--
-- Name: service_required_doc service_required_doc_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_required_doc
    ADD CONSTRAINT service_required_doc_pkey PRIMARY KEY (id);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (id);


--
-- Name: signature_audit_log signature_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.signature_audit_log
    ADD CONSTRAINT signature_audit_log_pkey PRIMARY KEY (id);


--
-- Name: subscription_execution subscription_execution_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscription_execution
    ADD CONSTRAINT subscription_execution_pkey PRIMARY KEY (id);


--
-- Name: sync_conflict sync_conflict_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_conflict
    ADD CONSTRAINT sync_conflict_pkey PRIMARY KEY (id);


--
-- Name: sync_op_log sync_op_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_op_log
    ADD CONSTRAINT sync_op_log_pkey PRIMARY KEY (op_id);


--
-- Name: sync_telemetry_event sync_telemetry_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_telemetry_event
    ADD CONSTRAINT sync_telemetry_event_pkey PRIMARY KEY (id);


--
-- Name: system_browser_view system_browser_view_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_browser_view
    ADD CONSTRAINT system_browser_view_pkey PRIMARY KEY (id);


--
-- Name: system_log system_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_log
    ADD CONSTRAINT system_log_pkey PRIMARY KEY (id);


--
-- Name: system_setting system_setting_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_setting
    ADD CONSTRAINT system_setting_pkey PRIMARY KEY (key);


--
-- Name: translation_change translation_change_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_change
    ADD CONSTRAINT translation_change_pkey PRIMARY KEY (id);


--
-- Name: translation_key translation_key_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_key
    ADD CONSTRAINT translation_key_pkey PRIMARY KEY (id);


--
-- Name: translation_language translation_language_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_language
    ADD CONSTRAINT translation_language_pkey PRIMARY KEY (id);


--
-- Name: translation_module_settings translation_module_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_module_settings
    ADD CONSTRAINT translation_module_settings_pkey PRIMARY KEY (id);


--
-- Name: translation_notification translation_notification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_notification
    ADD CONSTRAINT translation_notification_pkey PRIMARY KEY (id);


--
-- Name: translation_value translation_value_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_value
    ADD CONSTRAINT translation_value_pkey PRIMARY KEY (id);


--
-- Name: translation_version translation_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_version
    ADD CONSTRAINT translation_version_pkey PRIMARY KEY (id);


--
-- Name: unified_application_log unified_application_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unified_application_log
    ADD CONSTRAINT unified_application_log_pkey PRIMARY KEY (id);


--
-- Name: user_ai_settings user_ai_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_ai_settings
    ADD CONSTRAINT user_ai_settings_pkey PRIMARY KEY (id);


--
-- Name: user_browser_preset user_browser_preset_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_browser_preset
    ADD CONSTRAINT user_browser_preset_pkey PRIMARY KEY (id);


--
-- Name: user_certificate user_certificate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_certificate
    ADD CONSTRAINT user_certificate_pkey PRIMARY KEY (id);


--
-- Name: user_configuration user_configuration_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_configuration
    ADD CONSTRAINT user_configuration_pkey PRIMARY KEY (id);


--
-- Name: user_invitation user_invitation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_invitation
    ADD CONSTRAINT user_invitation_pkey PRIMARY KEY (id);


--
-- Name: user_login_log user_login_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_login_log
    ADD CONSTRAINT user_login_log_pkey PRIMARY KEY (id);


--
-- Name: user_office user_office_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_office
    ADD CONSTRAINT user_office_pkey PRIMARY KEY (id);


--
-- Name: user user_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (id);


--
-- Name: user_theme_preference user_theme_preference_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_theme_preference
    ADD CONSTRAINT user_theme_preference_pkey PRIMARY KEY (user_id);


--
-- Name: activity_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_code_idx ON public.activity USING btree (code);


--
-- Name: activity_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX activity_code_key ON public.activity USING btree (code);


--
-- Name: activity_event_activity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_event_activity_id_idx ON public.activity_event USING btree (activity_id);


--
-- Name: activity_event_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_event_beneficiary_id_idx ON public.activity_event USING btree (beneficiary_id);


--
-- Name: activity_event_center_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_event_center_id_idx ON public.activity_event USING btree (center_id);


--
-- Name: activity_event_event_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_event_event_date_idx ON public.activity_event USING btree (event_date);


--
-- Name: activity_event_session_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_event_session_id_idx ON public.activity_event USING btree (session_id);


--
-- Name: activity_event_specialist_activity_event_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX activity_event_specialist_activity_event_id_user_id_key ON public.activity_event_specialist USING btree (activity_event_id, user_id);


--
-- Name: activity_event_specialist_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activity_event_specialist_user_id_idx ON public.activity_event_specialist USING btree (user_id);


--
-- Name: address_book_ai_score_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_ai_score_idx ON public.address_book USING btree (ai_score);


--
-- Name: address_book_consent_given_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_consent_given_idx ON public.address_book USING btree (consent_given);


--
-- Name: address_book_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_created_at_idx ON public.address_book USING btree (created_at);


--
-- Name: address_book_follow_up_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_follow_up_at_idx ON public.address_book USING btree (follow_up_at);


--
-- Name: address_book_gravatar_hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_gravatar_hash_idx ON public.address_book USING btree (gravatar_hash);


--
-- Name: address_book_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_office_id_idx ON public.address_book USING btree (office_id);


--
-- Name: address_book_relationship_from_id_to_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX address_book_relationship_from_id_to_id_key ON public.address_book_relationship USING btree (from_id, to_id);


--
-- Name: address_book_relationship_to_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_relationship_to_id_idx ON public.address_book_relationship USING btree (to_id);


--
-- Name: address_book_saved_search_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_saved_search_office_id_idx ON public.address_book_saved_search USING btree (office_id);


--
-- Name: address_book_saved_search_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_saved_search_user_id_idx ON public.address_book_saved_search USING btree (user_id);


--
-- Name: address_book_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX address_book_soft_delete_idx ON public.address_book USING btree (soft_delete);


--
-- Name: ai_eval_passed_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_eval_passed_idx ON public.ai_eval USING btree (passed);


--
-- Name: ai_eval_run_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_eval_run_at_idx ON public.ai_eval USING btree (last_run_at);


--
-- Name: ai_eval_surface_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_eval_surface_idx ON public.ai_eval USING btree (surface);


--
-- Name: ai_prompt_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_prompt_log_created_at_idx ON public.ai_prompt_log USING btree (created_at);


--
-- Name: ai_prompt_log_feature_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_prompt_log_feature_idx ON public.ai_prompt_log USING btree (feature);


--
-- Name: ai_prompt_log_office_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_prompt_log_office_created_idx ON public.ai_prompt_log USING btree (office_id, created_at DESC);


--
-- Name: ai_prompt_log_surface_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_prompt_log_surface_idx ON public.ai_prompt_log USING btree (surface);


--
-- Name: ai_prompt_log_user_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_prompt_log_user_created_idx ON public.ai_prompt_log USING btree (user_id, created_at DESC);


--
-- Name: alert_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_created_at_idx ON public.alert USING btree (created_at);


--
-- Name: alert_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_entity_idx ON public.alert USING btree (entity_model, entity_id, created_at DESC);


--
-- Name: alert_recipient_alert_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_recipient_alert_id_idx ON public.alert_recipient USING btree (alert_id);


--
-- Name: alert_recipient_alert_id_recipient_type_recipient_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX alert_recipient_alert_id_recipient_type_recipient_id_key ON public.alert_recipient USING btree (alert_id, recipient_type, recipient_id);


--
-- Name: alert_sent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_sent_idx ON public.alert USING btree (sent);


--
-- Name: alert_template_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX alert_template_name_key ON public.alert_template USING btree (name);


--
-- Name: alert_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_type_idx ON public.alert USING btree (type);


--
-- Name: alert_user_alert_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_user_alert_id_idx ON public.alert_user USING btree (alert_id);


--
-- Name: alert_user_alert_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX alert_user_alert_id_user_id_key ON public.alert_user USING btree (alert_id, user_id);


--
-- Name: alert_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_user_id_idx ON public.alert USING btree (user_id);


--
-- Name: alert_user_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX alert_user_user_id_idx ON public.alert_user USING btree (user_id);


--
-- Name: anonymizer_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anonymizer_log_created_at_idx ON public.anonymizer_log USING btree (created_at DESC);


--
-- Name: anonymizer_log_entity_type_entity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anonymizer_log_entity_type_entity_id_idx ON public.anonymizer_log USING btree (entity_type, entity_id);


--
-- Name: anonymizer_log_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anonymizer_log_status_idx ON public.anonymizer_log USING btree (status);


--
-- Name: anonymizer_preset_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anonymizer_preset_name_idx ON public.anonymizer_preset USING btree (name);


--
-- Name: audit_access_log_admin_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_access_log_admin_user_id_idx ON public.audit_access_log USING btree (admin_user_id);


--
-- Name: audit_access_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_access_log_created_at_idx ON public.audit_access_log USING btree (created_at);


--
-- Name: audit_access_log_log_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_access_log_log_type_idx ON public.audit_access_log USING btree (log_type);


--
-- Name: beneficiary_assigned_worker_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_assigned_worker_idx ON public.beneficiary USING btree (assigned_worker_id);


--
-- Name: beneficiary_case_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX beneficiary_case_code_key ON public.beneficiary USING btree (case_code);


--
-- Name: beneficiary_contact_beneficiary_id_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_contact_beneficiary_id_soft_delete_idx ON public.beneficiary_contact USING btree (beneficiary_id, soft_delete);


--
-- Name: beneficiary_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_created_at_idx ON public.beneficiary USING btree (created_at DESC);


--
-- Name: beneficiary_deletion_requested_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_deletion_requested_idx ON public.beneficiary USING btree (deletion_requested_at);


--
-- Name: beneficiary_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_email_idx ON public.beneficiary USING btree (email);


--
-- Name: beneficiary_email_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_email_trgm_idx ON public.beneficiary USING gin (email public.gin_trgm_ops);


--
-- Name: beneficiary_first_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_first_name_trgm_idx ON public.beneficiary USING gin (first_name public.gin_trgm_ops);


--
-- Name: beneficiary_form_assignment_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_form_assignment_beneficiary_idx ON public.beneficiary_form_assignment USING btree (beneficiary_id);


--
-- Name: beneficiary_form_assignment_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_form_assignment_form_idx ON public.beneficiary_form_assignment USING btree (form_definition_id);


--
-- Name: beneficiary_form_assignment_form_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_form_assignment_form_status_idx ON public.beneficiary_form_assignment USING btree (form_status);


--
-- Name: beneficiary_form_assignment_status_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_form_assignment_status_due_idx ON public.beneficiary_form_assignment USING btree (status, due_at);


--
-- Name: beneficiary_gender_ct_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_gender_ct_idx ON public.beneficiary USING btree (gender_ct);


--
-- Name: beneficiary_last_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_last_name_trgm_idx ON public.beneficiary USING gin (last_name public.gin_trgm_ops);


--
-- Name: beneficiary_locked_until_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_locked_until_idx ON public.beneficiary USING btree (locked_until);


--
-- Name: beneficiary_note_beneficiary_id_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_note_beneficiary_id_soft_delete_idx ON public.beneficiary_note USING btree (beneficiary_id, soft_delete);


--
-- Name: beneficiary_office_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_office_created_at_idx ON public.beneficiary USING btree (office_id, created_at DESC);


--
-- Name: beneficiary_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_office_id_idx ON public.beneficiary USING btree (office_id);


--
-- Name: beneficiary_risk_level_ct_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_risk_level_ct_idx ON public.beneficiary USING btree (risk_level_ct);


--
-- Name: beneficiary_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_soft_delete_idx ON public.beneficiary USING btree (soft_delete);


--
-- Name: beneficiary_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_status_idx ON public.beneficiary USING btree (status);


--
-- Name: beneficiary_username_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_username_idx ON public.beneficiary USING btree (username);


--
-- Name: beneficiary_username_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beneficiary_username_trgm_idx ON public.beneficiary USING gin (username public.gin_trgm_ops);


--
-- Name: broadcast_recipient_broadcasting_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX broadcast_recipient_broadcasting_id_idx ON public.broadcast_recipient USING btree (broadcasting_id);


--
-- Name: broadcast_recipient_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX broadcast_recipient_status_idx ON public.broadcast_recipient USING btree (status);


--
-- Name: broadcasting_requested_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX broadcasting_requested_by_idx ON public.broadcasting USING btree (requested_by);


--
-- Name: broadcasting_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX broadcasting_status_idx ON public.broadcasting USING btree (status);


--
-- Name: bug_report_assignment_bug_report_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX bug_report_assignment_bug_report_id_key ON public.bug_report_assignment USING btree (bug_report_id);


--
-- Name: bug_report_comment_report_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_comment_report_idx ON public.bug_report_comment USING btree (bug_report_id, created_at DESC);


--
-- Name: bug_report_duplicate_of_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_duplicate_of_idx ON public.bug_report USING btree (duplicate_of);


--
-- Name: bug_report_history_report_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_history_report_idx ON public.bug_report_history USING btree (bug_report_id, created_at DESC);


--
-- Name: bug_report_priority_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_priority_idx ON public.bug_report USING btree (priority);


--
-- Name: bug_report_severity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_severity_idx ON public.bug_report USING btree (severity);


--
-- Name: bug_report_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_status_idx ON public.bug_report USING btree (status);


--
-- Name: bug_report_title_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_title_idx ON public.bug_report USING btree (title);


--
-- Name: bug_report_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bug_report_user_idx ON public.bug_report USING btree (user_id, created_at DESC);


--
-- Name: catalog_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_code_idx ON public.catalog USING btree (code);


--
-- Name: catalog_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX catalog_code_key ON public.catalog USING btree (code);


--
-- Name: catalog_dependency_child_id_parent_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX catalog_dependency_child_id_parent_id_key ON public.catalog_dependency USING btree (child_id, parent_id);


--
-- Name: catalog_dependency_parent_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_dependency_parent_id_idx ON public.catalog_dependency USING btree (parent_id);


--
-- Name: catalog_fe_component_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_fe_component_idx ON public.catalog USING btree (fe_component_id);


--
-- Name: catalog_fe_uid_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX catalog_fe_uid_key ON public.catalog USING btree (fe_uid);


--
-- Name: catalog_item_catalog_id_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX catalog_item_catalog_id_code_key ON public.catalog_item USING btree (catalog_id, code);


--
-- Name: catalog_item_catalog_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_item_catalog_id_idx ON public.catalog_item USING btree (catalog_id);


--
-- Name: catalog_item_parent_item_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_item_parent_item_id_idx ON public.catalog_item USING btree (parent_item_id);


--
-- Name: catalog_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_office_id_idx ON public.catalog USING btree (office_id);


--
-- Name: catalog_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_parent_idx ON public.catalog USING btree (parent_catalog_id);


--
-- Name: catalog_scope_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX catalog_scope_project_idx ON public.catalog USING btree (scope, project_id);


--
-- Name: center_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_code_idx ON public.center USING btree (code);


--
-- Name: center_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX center_code_key ON public.center USING btree (code);


--
-- Name: center_enrollment_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_enrollment_beneficiary_id_idx ON public.center_enrollment USING btree (beneficiary_id);


--
-- Name: center_enrollment_center_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_enrollment_center_id_idx ON public.center_enrollment USING btree (center_id);


--
-- Name: center_enrollment_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_enrollment_status_idx ON public.center_enrollment USING btree (status);


--
-- Name: center_required_doc_center_id_dms_def_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX center_required_doc_center_id_dms_def_id_key ON public.center_required_doc USING btree (center_id, dms_def_id);


--
-- Name: center_required_doc_center_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_required_doc_center_id_idx ON public.center_required_doc USING btree (center_id);


--
-- Name: center_required_doc_dms_def_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_required_doc_dms_def_id_idx ON public.center_required_doc USING btree (dms_def_id);


--
-- Name: center_service_center_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_service_center_id_idx ON public.center_service USING btree (center_id);


--
-- Name: center_service_center_id_service_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX center_service_center_id_service_id_key ON public.center_service USING btree (center_id, service_id);


--
-- Name: center_service_service_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX center_service_service_id_idx ON public.center_service USING btree (service_id);


--
-- Name: comms_log_contact_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX comms_log_contact_id_idx ON public.comms_log USING btree (contact_id);


--
-- Name: comms_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX comms_log_created_at_idx ON public.comms_log USING btree (created_at);


--
-- Name: comms_log_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX comms_log_user_id_idx ON public.comms_log USING btree (user_id);


--
-- Name: consent_acceptance_agreement_id_accepted_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consent_acceptance_agreement_id_accepted_at_idx ON public.consent_acceptance USING btree (agreement_id, accepted_at);


--
-- Name: consent_acceptance_identity_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX consent_acceptance_identity_uq ON public.consent_acceptance USING btree (subject_type, subject_id, agreement_id, translation_id);


--
-- Name: consent_acceptance_subject_type_subject_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consent_acceptance_subject_type_subject_id_idx ON public.consent_acceptance USING btree (subject_type, subject_id);


--
-- Name: consent_agreement_audience_is_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consent_agreement_audience_is_active_idx ON public.consent_agreement USING btree (audience, is_active);


--
-- Name: consent_agreement_version_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX consent_agreement_version_id_key ON public.consent_agreement USING btree (version_id);


--
-- Name: consent_translation_agreement_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consent_translation_agreement_id_idx ON public.consent_translation USING btree (agreement_id);


--
-- Name: consent_translation_agreement_id_lang_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX consent_translation_agreement_id_lang_key ON public.consent_translation USING btree (agreement_id, lang);


--
-- Name: custom_query_definition_created_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX custom_query_definition_created_by_idx ON public.custom_query_definition USING btree (created_by);


--
-- Name: custom_query_definition_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX custom_query_definition_soft_delete_idx ON public.custom_query_definition USING btree (soft_delete);


--
-- Name: dashboard_user_sort_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dashboard_user_sort_idx ON public.dashboard USING btree (user_id, sort_order);


--
-- Name: data_import_batch_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_batch_created_at_idx ON public.data_import_batch USING btree (created_at DESC);


--
-- Name: data_import_batch_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_batch_status_idx ON public.data_import_batch USING btree (status);


--
-- Name: data_import_batch_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_batch_user_id_idx ON public.data_import_batch USING btree (user_id);


--
-- Name: data_import_batch_validationStatus_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "data_import_batch_validationStatus_idx" ON public.data_import_batch USING btree ("validationStatus");


--
-- Name: data_import_row_batch_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_row_batch_id_idx ON public.data_import_row USING btree (batch_id);


--
-- Name: data_import_row_batch_id_level_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_row_batch_id_level_idx ON public.data_import_row USING btree (batch_id, level);


--
-- Name: data_import_row_parent_row_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_row_parent_row_id_idx ON public.data_import_row USING btree (parent_row_id);


--
-- Name: data_import_row_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_row_status_idx ON public.data_import_row USING btree (status);


--
-- Name: data_import_template_entity_type_level_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_template_entity_type_level_idx ON public.data_import_template USING btree (entity_type, level);


--
-- Name: data_import_template_office_id_is_shared_with_office_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_template_office_id_is_shared_with_office_idx ON public.data_import_template USING btree (office_id, is_shared_with_office);


--
-- Name: data_import_template_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_import_template_owner_id_idx ON public.data_import_template USING btree (owner_id);


--
-- Name: dms_category_ct_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_category_ct_idx ON public.dms USING btree (category_ct);


--
-- Name: dms_chunk_document_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_chunk_document_id_idx ON public.dms_chunk USING btree (document_id);


--
-- Name: dms_def_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_def_id ON public.dms USING btree (dms_def_id);


--
-- Name: dms_log_action_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_log_action_type ON public.dms_log USING btree (action_type);


--
-- Name: dms_log_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_log_created_at ON public.dms_log USING btree (created_at);


--
-- Name: dms_log_document_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_log_document_id ON public.dms_log USING btree (document_id);


--
-- Name: dms_log_model; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_log_model ON public.dms_log USING btree (model);


--
-- Name: dms_log_model_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_log_model_id ON public.dms_log USING btree (model_id);


--
-- Name: dms_log_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_log_user_id ON public.dms_log USING btree (user_id);


--
-- Name: dms_model_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_model_idx ON public.dms USING btree (model, model_id);


--
-- Name: dms_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_name_trgm_idx ON public.dms USING gin (name public.gin_trgm_ops);


--
-- Name: dms_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_office_id_idx ON public.dms USING btree (office_id);


--
-- Name: dms_parse_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_parse_status_idx ON public.dms USING btree (parse_status);


--
-- Name: dms_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_user_id_idx ON public.dms USING btree (user_id);


--
-- Name: dms_version_doc_version_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX dms_version_doc_version_uq ON public.dms_version USING btree (document_id, version);


--
-- Name: dms_version_document_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dms_version_document_id_idx ON public.dms_version USING btree (document_id);


--
-- Name: donation_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX donation_beneficiary_id_idx ON public.donation USING btree (beneficiary_id);


--
-- Name: donation_item_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX donation_item_code_idx ON public.donation_item USING btree (code);


--
-- Name: donation_item_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX donation_item_code_key ON public.donation_item USING btree (code);


--
-- Name: donation_line_donation_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX donation_line_donation_id_idx ON public.donation_line USING btree (donation_id);


--
-- Name: donation_line_donation_item_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX donation_line_donation_item_id_idx ON public.donation_line USING btree (donation_item_id);


--
-- Name: email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email ON public."user" USING btree (email);


--
-- Name: engagement_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX engagement_beneficiary_id_idx ON public.engagement USING btree (beneficiary_id);


--
-- Name: engagement_pathway_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX engagement_pathway_id_idx ON public.engagement USING btree (pathway_id);


--
-- Name: enrollment_note_enrollment_id_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX enrollment_note_enrollment_id_soft_delete_idx ON public.enrollment_note USING btree (enrollment_id, soft_delete);


--
-- Name: entity_audit_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_audit_log_created_at_idx ON public.entity_audit_log USING btree (created_at DESC);


--
-- Name: entity_audit_log_import_batch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_audit_log_import_batch_idx ON public.entity_audit_log USING btree (import_batch_id);


--
-- Name: entity_audit_log_model_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_audit_log_model_entity_idx ON public.entity_audit_log USING btree (model, entity_id, created_at DESC);


--
-- Name: entity_audit_log_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_audit_log_user_idx ON public.entity_audit_log USING btree (user_id, created_at DESC);


--
-- Name: entity_version_log_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_version_log_created_idx ON public.entity_version_log USING btree (created_at DESC);


--
-- Name: entity_version_log_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_version_log_entity_idx ON public.entity_version_log USING btree (entity_type, entity_id);


--
-- Name: entity_version_log_entity_version_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX entity_version_log_entity_version_uq ON public.entity_version_log USING btree (entity_type, entity_id, version);


--
-- Name: entity_version_log_import_batch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entity_version_log_import_batch_idx ON public.entity_version_log USING btree (import_batch_id);


--
-- Name: fe_component_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_component_project_idx ON public.fe_component USING btree (project_id);


--
-- Name: fe_form_version_form_id_version_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fe_form_version_form_id_version_key ON public.fe_form_version USING btree (form_id, version);


--
-- Name: fe_form_version_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_form_version_form_idx ON public.fe_form_version USING btree (form_id);


--
-- Name: fe_service_component_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_service_component_idx ON public.fe_service USING btree (component_id);


--
-- Name: fe_service_form_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_service_form_form_idx ON public.fe_service_form USING btree (form_id);


--
-- Name: fe_service_form_service_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_service_form_service_idx ON public.fe_service_form USING btree (service_id);


--
-- Name: fe_service_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_service_project_idx ON public.fe_service USING btree (project_id);


--
-- Name: fe_undo_log_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_undo_log_form_idx ON public.fe_undo_log USING btree (form_id, created_at);


--
-- Name: fe_workbench_form_component_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_workbench_form_component_idx ON public.fe_workbench_form USING btree (component_id);


--
-- Name: fe_workbench_form_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_workbench_form_project_idx ON public.fe_workbench_form USING btree (project_id);


--
-- Name: fe_workbench_form_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fe_workbench_form_status_idx ON public.fe_workbench_form USING btree (status);


--
-- Name: fe_workbench_form_uid_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fe_workbench_form_uid_key ON public.fe_workbench_form USING btree (uid);


--
-- Name: form_access_token_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_access_token_expires_idx ON public.form_access_token USING btree (expires_at);


--
-- Name: form_access_token_standalone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_access_token_standalone_idx ON public.form_access_token USING btree (form_standalone_id);


--
-- Name: form_access_token_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_access_token_token_hash_key ON public.form_access_token USING btree (token_hash);


--
-- Name: form_assignment_market_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_assignment_market_idx ON public.form_assignment USING btree (marketplace_id);


--
-- Name: form_assignment_scope_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_assignment_scope_idx ON public.form_assignment USING btree (scope_kind, scope_value);


--
-- Name: form_definition_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_definition_name_trgm_idx ON public.form_definition USING gin (name public.gin_trgm_ops);


--
-- Name: form_definition_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_definition_slug_key ON public.form_definition USING btree (slug);


--
-- Name: form_definition_slug_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_definition_slug_trgm_idx ON public.form_definition USING gin (slug public.gin_trgm_ops);


--
-- Name: form_definition_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_definition_status_idx ON public.form_definition USING btree (status);


--
-- Name: form_definition_version_form_id_version_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_definition_version_form_id_version_key ON public.form_definition_version USING btree (form_id, version);


--
-- Name: form_definition_version_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_definition_version_form_idx ON public.form_definition_version USING btree (form_id);


--
-- Name: form_engine_translation_lang_module_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_engine_translation_lang_module_idx ON public.form_engine_translation USING btree (lang, module);


--
-- Name: form_engine_translation_module_key_lang_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_engine_translation_module_key_lang_key ON public.form_engine_translation USING btree (module, key, lang);


--
-- Name: form_export_job_form_definition_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_export_job_form_definition_id_status_idx ON public.form_export_job USING btree (form_definition_id, status);


--
-- Name: form_export_job_requested_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_export_job_requested_at_idx ON public.form_export_job USING btree (requested_at DESC);


--
-- Name: form_export_job_requested_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_export_job_requested_by_idx ON public.form_export_job USING btree (requested_by);


--
-- Name: form_export_job_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_export_job_status_idx ON public.form_export_job USING btree (status);


--
-- Name: form_field_value_form_field_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_field_value_form_field_code_idx ON public.form_field_value USING btree (form_id, field_key, code);


--
-- Name: form_field_value_form_field_uid_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_field_value_form_field_uid_idx ON public.form_field_value USING btree (form_id, field_key, uid);


--
-- Name: form_field_value_record_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_field_value_record_form_idx ON public.form_field_value USING btree (record_id, form_id);


--
-- Name: form_marketplace_form_def_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_marketplace_form_def_idx ON public.form_marketplace USING btree (form_definition_id);


--
-- Name: form_marketplace_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_marketplace_status_idx ON public.form_marketplace USING btree (status);


--
-- Name: form_page_published_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_page_published_idx ON public.form_page USING btree (published_at);


--
-- Name: form_page_standalone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_page_standalone_idx ON public.form_page USING btree (form_standalone_id);


--
-- Name: form_pivot_data_source_form_definition_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_pivot_data_source_form_definition_id_key ON public.form_pivot_data_source USING btree (form_definition_id);


--
-- Name: form_pivot_data_source_query_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_pivot_data_source_query_key_idx ON public.form_pivot_data_source USING btree (query_key);


--
-- Name: form_pivot_data_source_query_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_pivot_data_source_query_key_key ON public.form_pivot_data_source USING btree (query_key);


--
-- Name: form_pivot_meta_form_definition_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_pivot_meta_form_definition_id_key ON public.form_pivot_meta USING btree (form_definition_id);


--
-- Name: form_pivot_meta_refresh_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_pivot_meta_refresh_status_idx ON public.form_pivot_meta USING btree (refresh_status);


--
-- Name: form_pivot_meta_refresh_status_last_refreshed_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_pivot_meta_refresh_status_last_refreshed_at_idx ON public.form_pivot_meta USING btree (refresh_status, last_refreshed_at);


--
-- Name: form_placement_kind_target_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_placement_kind_target_idx ON public.form_placement USING btree (kind, target);


--
-- Name: form_placement_standalone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_placement_standalone_idx ON public.form_placement USING btree (form_standalone_id);


--
-- Name: form_profile_config_form_definition_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_profile_config_form_definition_id_idx ON public.form_profile_config USING btree (form_definition_id);


--
-- Name: form_profile_config_form_definition_id_scope_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_profile_config_form_definition_id_scope_type_idx ON public.form_profile_config USING btree (form_definition_id, scope_type);


--
-- Name: form_profile_config_form_definition_id_scope_type_scope_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_profile_config_form_definition_id_scope_type_scope_id_key ON public.form_profile_config USING btree (form_definition_id, scope_type, scope_id);


--
-- Name: form_response_amendment_amended_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_amendment_amended_at_idx ON public.form_response_amendment USING btree (amended_at DESC);


--
-- Name: form_response_amendment_amended_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_amendment_amended_by_idx ON public.form_response_amendment USING btree (amended_by);


--
-- Name: form_response_amendment_response_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_amendment_response_id_idx ON public.form_response_amendment USING btree (response_id);


--
-- Name: form_response_amendment_response_id_version_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_amendment_response_id_version_idx ON public.form_response_amendment USING btree (response_id, version);


--
-- Name: form_response_form_submitted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_form_submitted_idx ON public.form_response USING btree (form_definition_id, submitted_at);


--
-- Name: form_response_record_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_record_idx ON public.form_response USING btree (record_model, record_id);


--
-- Name: form_response_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_status_idx ON public.form_response USING btree (status);


--
-- Name: form_response_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_user_idx ON public.form_response USING btree (user_id);


--
-- Name: form_response_values_gin_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_response_values_gin_idx ON public.form_response USING gin ("values" jsonb_path_ops);


--
-- Name: form_schema_draft_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_schema_draft_created_at_idx ON public.form_schema_draft USING btree (created_at DESC);


--
-- Name: form_schema_draft_created_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_schema_draft_created_by_idx ON public.form_schema_draft USING btree (created_by);


--
-- Name: form_schema_draft_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_schema_draft_status_idx ON public.form_schema_draft USING btree (status);


--
-- Name: form_standalone_form_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_standalone_form_idx ON public.form_standalone USING btree (form_definition_id);


--
-- Name: form_standalone_portal_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_standalone_portal_idx ON public.form_standalone USING btree (portal_visible) WHERE (portal_visible = true);


--
-- Name: form_standalone_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_standalone_status_idx ON public.form_standalone USING btree (status);


--
-- Name: form_template_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX form_template_category_idx ON public.form_template USING btree (category_id);


--
-- Name: form_template_category_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_template_category_slug_key ON public.form_template_category USING btree (slug);


--
-- Name: form_template_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX form_template_slug_key ON public.form_template USING btree (slug);


--
-- Name: generated_report_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX generated_report_hash_key ON public.generated_report USING btree (hash);


--
-- Name: generated_report_job_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX generated_report_job_id_key ON public.generated_report USING btree (job_id);


--
-- Name: generated_report_requested_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX generated_report_requested_by_idx ON public.generated_report USING btree (requested_by);


--
-- Name: generated_report_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX generated_report_status_idx ON public.generated_report USING btree (status);


--
-- Name: generated_report_template_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX generated_report_template_id_idx ON public.generated_report USING btree (template_id);


--
-- Name: indicator_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX indicator_code_key ON public.indicator USING btree (code);


--
-- Name: indicator_field_binding_form_definition_id_field_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX indicator_field_binding_form_definition_id_field_name_key ON public.indicator_field_binding USING btree (form_definition_id, field_name);


--
-- Name: indicator_field_binding_form_definition_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX indicator_field_binding_form_definition_id_idx ON public.indicator_field_binding USING btree (form_definition_id);


--
-- Name: indicator_field_binding_indicator_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX indicator_field_binding_indicator_id_idx ON public.indicator_field_binding USING btree (indicator_id);


--
-- Name: internal_message_from_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX internal_message_from_user_id_idx ON public.internal_message USING btree (from_user_id);


--
-- Name: internal_message_to_user_id_archived_read_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX internal_message_to_user_id_archived_read_at_idx ON public.internal_message USING btree (to_user_id, archived, read_at);


--
-- Name: library_attachment_entity_type_entity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_attachment_entity_type_entity_id_idx ON public.library_attachment USING btree (entity_type, entity_id);


--
-- Name: library_attachment_library_id_entity_type_entity_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX library_attachment_library_id_entity_type_entity_id_key ON public.library_attachment USING btree (library_id, entity_type, entity_id);


--
-- Name: library_attachment_library_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_attachment_library_id_idx ON public.library_attachment USING btree (library_id);


--
-- Name: library_category_ct_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_category_ct_idx ON public.library USING btree (category_ct);


--
-- Name: library_chunk_library_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_chunk_library_id_idx ON public.library_chunk USING btree (library_id);


--
-- Name: library_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_expires_at_idx ON public.library USING btree (expires_at);


--
-- Name: library_favorite_library_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX library_favorite_library_id_user_id_key ON public.library_favorite USING btree (library_id, user_id);


--
-- Name: library_favorite_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_favorite_user_id_idx ON public.library_favorite USING btree (user_id);


--
-- Name: library_file_version_library_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_file_version_library_id_idx ON public.library_file_version USING btree (library_id);


--
-- Name: library_file_version_library_id_version_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX library_file_version_library_id_version_key ON public.library_file_version USING btree (library_id, version);


--
-- Name: library_log_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_log_action_type_idx ON public.library_log USING btree (action_type);


--
-- Name: library_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_log_created_at_idx ON public.library_log USING btree (created_at);


--
-- Name: library_log_library_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_log_library_id_idx ON public.library_log USING btree (library_id);


--
-- Name: library_log_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_log_user_id_idx ON public.library_log USING btree (user_id);


--
-- Name: library_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_office_id_idx ON public.library USING btree (office_id);


--
-- Name: library_progress_library_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_progress_library_id_idx ON public.library_progress USING btree (library_id);


--
-- Name: library_progress_library_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX library_progress_library_id_user_id_key ON public.library_progress USING btree (library_id, user_id);


--
-- Name: library_progress_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_progress_user_id_idx ON public.library_progress USING btree (user_id);


--
-- Name: library_quick_link_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_quick_link_idx ON public.library USING btree (quick_link);


--
-- Name: library_quick_link_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX library_quick_link_key ON public.library USING btree (quick_link);


--
-- Name: library_soft_delete_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_soft_delete_idx ON public.library USING btree (soft_delete);


--
-- Name: library_sort_order_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_sort_order_created_at_idx ON public.library USING btree (sort_order, created_at DESC);


--
-- Name: library_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_status_idx ON public.library USING btree (status);


--
-- Name: library_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_type_idx ON public.library USING btree (type);


--
-- Name: library_upload_session_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_upload_session_expires_at_idx ON public.library_upload_session USING btree (expires_at);


--
-- Name: library_upload_session_library_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_upload_session_library_id_idx ON public.library_upload_session USING btree (library_id);


--
-- Name: library_upload_session_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX library_upload_session_status_idx ON public.library_upload_session USING btree (status);


--
-- Name: log_deletion_archive_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX log_deletion_archive_created_at_idx ON public.log_deletion_archive USING btree (created_at DESC);


--
-- Name: log_deletion_archive_model_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX log_deletion_archive_model_idx ON public.log_deletion_archive USING btree (model);


--
-- Name: measurement_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX measurement_beneficiary_id_idx ON public.measurement USING btree (beneficiary_id);


--
-- Name: measurement_beneficiary_id_indicator_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX measurement_beneficiary_id_indicator_id_idx ON public.measurement USING btree (beneficiary_id, indicator_id);


--
-- Name: measurement_indicator_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX measurement_indicator_id_idx ON public.measurement USING btree (indicator_id);


--
-- Name: measurement_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX measurement_office_id_idx ON public.measurement USING btree (office_id);


--
-- Name: measurement_scale_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX measurement_scale_code_key ON public.measurement_scale USING btree (code);


--
-- Name: measurement_source_response_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX measurement_source_response_id_idx ON public.measurement USING btree (source_response_id);


--
-- Name: mv_beneficiary_stats_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX mv_beneficiary_stats_office_id_idx ON public.mv_beneficiary_stats USING btree (office_id);


--
-- Name: mv_office_load_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX mv_office_load_office_id_idx ON public.mv_office_load USING btree (office_id);


--
-- Name: name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX name ON public.role USING btree (name);


--
-- Name: notification_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_created_at_idx ON public.notification USING btree (created_at);


--
-- Name: notification_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_user_id_created_at_idx ON public.notification USING btree (user_id, created_at DESC);


--
-- Name: notification_user_id_read_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_user_id_read_idx ON public.notification USING btree (user_id, read);


--
-- Name: office_ai_settings_cap_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_ai_settings_cap_key_idx ON public.office_ai_settings USING btree (cap_key);


--
-- Name: office_ai_settings_office_id_cap_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX office_ai_settings_office_id_cap_key_key ON public.office_ai_settings USING btree (office_id, cap_key);


--
-- Name: office_center_center_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_center_center_id_idx ON public.office_center USING btree (center_id);


--
-- Name: office_center_center_id_office_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX office_center_center_id_office_id_key ON public.office_center USING btree (center_id, office_id);


--
-- Name: office_center_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_center_office_id_idx ON public.office_center USING btree (office_id);


--
-- Name: office_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX office_code_key ON public.office USING btree (code);


--
-- Name: office_code_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_code_trgm_idx ON public.office USING gin (code public.gin_trgm_ops);


--
-- Name: office_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_id ON public.user_office USING btree (office_id);


--
-- Name: office_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_name_trgm_idx ON public.office USING gin (name public.gin_trgm_ops);


--
-- Name: office_type_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX office_type_id ON public.office USING btree (type_id);


--
-- Name: passkey_challenge_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX passkey_challenge_created_at ON public.passkey_challenge USING btree (created_at);


--
-- Name: passkey_challenge_user_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX passkey_challenge_user_type ON public.passkey_challenge USING btree (user_id, type);


--
-- Name: passkey_recovery_request_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX passkey_recovery_request_user_id_created_at_idx ON public.passkey_recovery_request USING btree (user_id, created_at);


--
-- Name: passkey_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX passkey_user_id ON public.passkey_credential USING btree (user_id);


--
-- Name: password_reset_token_token_hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX password_reset_token_token_hash_idx ON public.password_reset_token USING btree (token_hash);


--
-- Name: password_reset_token_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX password_reset_token_user_id_created_at_idx ON public.password_reset_token USING btree (user_id, created_at);


--
-- Name: pathway_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pathway_code_idx ON public.pathway USING btree (code);


--
-- Name: pathway_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pathway_code_key ON public.pathway USING btree (code);


--
-- Name: person_account_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX person_account_beneficiary_idx ON public.person_account USING btree (beneficiary_id);


--
-- Name: person_account_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX person_account_email_idx ON public.person_account USING btree (lower((email)::text));


--
-- Name: person_account_magic_link_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX person_account_magic_link_account_idx ON public.person_account_magic_link USING btree (person_account_id);


--
-- Name: person_account_magic_link_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX person_account_magic_link_expires_idx ON public.person_account_magic_link USING btree (expires_at);


--
-- Name: person_account_magic_link_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX person_account_magic_link_token_hash_key ON public.person_account_magic_link USING btree (token_hash);


--
-- Name: person_account_otp_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX person_account_otp_account_idx ON public.person_account_otp USING btree (person_account_id);


--
-- Name: person_account_otp_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX person_account_otp_expires_idx ON public.person_account_otp USING btree (expires_at);


--
-- Name: person_account_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX person_account_status_idx ON public.person_account USING btree (status);


--
-- Name: pki_certificate_serial_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pki_certificate_serial_number_key ON public.pki_certificate USING btree (serial_number);


--
-- Name: pki_certificate_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pki_certificate_status_idx ON public.pki_certificate USING btree (status);


--
-- Name: portal_assistant_log_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_assistant_log_beneficiary_idx ON public.portal_assistant_log USING btree (beneficiary_id, created_at DESC);


--
-- Name: portal_calendar_beneficiary_starts_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_calendar_beneficiary_starts_idx ON public.portal_calendar_event USING btree (beneficiary_id, starts_at);


--
-- Name: portal_certificate_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_certificate_beneficiary_idx ON public.portal_certificate USING btree (beneficiary_id, issued_at DESC);


--
-- Name: portal_email_verification_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_email_verification_beneficiary_idx ON public.portal_email_verification USING btree (beneficiary_id);


--
-- Name: portal_email_verification_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_email_verification_expires_idx ON public.portal_email_verification USING btree (expires_at);


--
-- Name: portal_email_verification_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX portal_email_verification_token_hash_key ON public.portal_email_verification USING btree (token_hash);


--
-- Name: portal_emergency_contact_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_emergency_contact_beneficiary_idx ON public.portal_emergency_contact USING btree (beneficiary_id);


--
-- Name: portal_faq_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_faq_category_idx ON public.portal_faq USING btree (category_ct);


--
-- Name: portal_invitation_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_invitation_beneficiary_idx ON public.portal_invitation USING btree (beneficiary_id);


--
-- Name: portal_invitation_code_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX portal_invitation_code_hash_key ON public.portal_invitation USING btree (code_hash);


--
-- Name: portal_invitation_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_invitation_expires_idx ON public.portal_invitation USING btree (expires_at);


--
-- Name: portal_library_favorite_beneficiary_id_library_item_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX portal_library_favorite_beneficiary_id_library_item_id_key ON public.portal_library_favorite USING btree (beneficiary_id, library_item_id);


--
-- Name: portal_library_favorite_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_library_favorite_beneficiary_idx ON public.portal_library_favorite USING btree (beneficiary_id);


--
-- Name: portal_library_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_library_type_idx ON public.portal_library_item USING btree (type);


--
-- Name: portal_library_visibility_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_library_visibility_idx ON public.portal_library_item USING btree (visibility, office_id);


--
-- Name: portal_notification_beneficiary_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_notification_beneficiary_created_idx ON public.portal_notification USING btree (beneficiary_id, created_at DESC);


--
-- Name: portal_notification_beneficiary_read_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_notification_beneficiary_read_idx ON public.portal_notification USING btree (beneficiary_id, read_at);


--
-- Name: portal_password_reset_beneficiary_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_password_reset_beneficiary_idx ON public.portal_password_reset USING btree (beneficiary_id);


--
-- Name: portal_password_reset_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_password_reset_expires_idx ON public.portal_password_reset USING btree (expires_at);


--
-- Name: portal_password_reset_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX portal_password_reset_token_hash_key ON public.portal_password_reset USING btree (token_hash);


--
-- Name: portal_support_ticket_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX portal_support_ticket_number_key ON public.portal_support_ticket USING btree (number);


--
-- Name: portal_ticket_beneficiary_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_ticket_beneficiary_updated_idx ON public.portal_support_ticket USING btree (beneficiary_id, updated_at DESC);


--
-- Name: portal_ticket_message_ticket_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_ticket_message_ticket_idx ON public.portal_support_ticket_message USING btree (ticket_id, created_at);


--
-- Name: portal_ticket_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX portal_ticket_status_idx ON public.portal_support_ticket USING btree (status);


--
-- Name: push_subscription_endpoint_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX push_subscription_endpoint_key ON public.push_subscription USING btree (endpoint);


--
-- Name: push_subscription_health_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_subscription_health_idx ON public.push_subscription USING btree (failure_count);


--
-- Name: push_subscription_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_subscription_user_idx ON public.push_subscription USING btree (user_id);


--
-- Name: refresh_token_family_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_token_family_idx ON public.refresh_token USING btree (family_id);


--
-- Name: refresh_token_revoked_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_token_revoked_idx ON public.refresh_token USING btree (revoked_at);


--
-- Name: refresh_token_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX refresh_token_token_hash_key ON public.refresh_token USING btree (token_hash);


--
-- Name: refresh_token_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_token_user_idx ON public.refresh_token USING btree (user_id, expires_at);


--
-- Name: report_api_key_key_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX report_api_key_key_hash_key ON public.report_api_key USING btree (key_hash);


--
-- Name: report_api_key_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_api_key_owner_id_idx ON public.report_api_key USING btree (owner_id);


--
-- Name: report_document_import_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_document_import_owner_id_idx ON public.report_document_import USING btree (owner_id);


--
-- Name: report_signature_created_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_signature_created_by_idx ON public.report_signature USING btree (created_by);


--
-- Name: report_signature_generated_report_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX report_signature_generated_report_id_key ON public.report_signature USING btree (generated_report_id);


--
-- Name: report_signature_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_signature_status_idx ON public.report_signature USING btree (status);


--
-- Name: report_signature_submission_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX report_signature_submission_id_key ON public.report_signature USING btree (submission_id);


--
-- Name: report_signature_template_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_signature_template_id_idx ON public.report_signature USING btree (template_id);


--
-- Name: report_subscription_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_subscription_status_idx ON public.report_subscription USING btree (status);


--
-- Name: report_subscription_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_subscription_user_id_idx ON public.report_subscription USING btree (user_id);


--
-- Name: report_template_v2_is_published_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_is_published_idx ON public.report_template_v2 USING btree (is_published);


--
-- Name: report_template_v2_lifecycle_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_lifecycle_status_idx ON public.report_template_v2 USING btree (lifecycle_status);


--
-- Name: report_template_v2_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_name_trgm_idx ON public.report_template_v2 USING gin (name public.gin_trgm_ops);


--
-- Name: report_template_v2_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_owner_id_idx ON public.report_template_v2 USING btree (owner_id);


--
-- Name: report_template_v2_slug_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_slug_idx ON public.report_template_v2 USING btree (slug);


--
-- Name: report_template_v2_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX report_template_v2_slug_key ON public.report_template_v2 USING btree (slug);


--
-- Name: report_template_v2_slug_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_slug_trgm_idx ON public.report_template_v2 USING gin (slug public.gin_trgm_ops);


--
-- Name: report_template_v2_source_template_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_v2_source_template_id_idx ON public.report_template_v2 USING btree (source_template_id);


--
-- Name: report_template_version_template_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX report_template_version_template_id_idx ON public.report_template_version USING btree (template_id);


--
-- Name: retention_audit_log_policy_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_audit_log_policy_id_idx ON public.retention_audit_log USING btree (policy_id);


--
-- Name: retention_audit_log_ran_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_audit_log_ran_at_idx ON public.retention_audit_log USING btree (ran_at DESC);


--
-- Name: retention_policy_enabled_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_policy_enabled_idx ON public.retention_policy USING btree (enabled);


--
-- Name: retention_policy_model_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_policy_model_idx ON public.retention_policy USING btree (model);


--
-- Name: revoked_certificate_serial_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX revoked_certificate_serial_number_key ON public.revoked_certificate USING btree (serial_number);


--
-- Name: role_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX role_id ON public.role_mapping USING btree (role_id);


--
-- Name: role_id_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX role_id_user_id ON public.role_mapping USING btree (role_id, user_id);


--
-- Name: scale_option_scale_id_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX scale_option_scale_id_code_key ON public.scale_option USING btree (scale_id, code);


--
-- Name: scale_option_scale_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX scale_option_scale_id_idx ON public.scale_option USING btree (scale_id);


--
-- Name: search_index_entity_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX search_index_entity_type_idx ON public.search_index USING btree (entity_type);


--
-- Name: search_index_office_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX search_index_office_id_idx ON public.search_index USING btree (office_id);


--
-- Name: service_activity_activity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_activity_activity_id_idx ON public.service_activity USING btree (activity_id);


--
-- Name: service_activity_service_id_activity_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX service_activity_service_id_activity_id_key ON public.service_activity USING btree (service_id, activity_id);


--
-- Name: service_activity_service_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_activity_service_id_idx ON public.service_activity USING btree (service_id);


--
-- Name: service_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_code_idx ON public.service USING btree (code);


--
-- Name: service_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX service_code_key ON public.service USING btree (code);


--
-- Name: service_required_doc_dms_def_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_required_doc_dms_def_id_idx ON public.service_required_doc USING btree (dms_def_id);


--
-- Name: service_required_doc_service_id_dms_def_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX service_required_doc_service_id_dms_def_id_key ON public.service_required_doc USING btree (service_id, dms_def_id);


--
-- Name: service_required_doc_service_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_required_doc_service_id_idx ON public.service_required_doc USING btree (service_id);


--
-- Name: session_beneficiary_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX session_beneficiary_id_idx ON public.session USING btree (beneficiary_id);


--
-- Name: session_family_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX session_family_id_key ON public.session USING btree (family_id);


--
-- Name: session_kind_last_seen_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX session_kind_last_seen_at_idx ON public.session USING btree (kind, last_seen_at);


--
-- Name: session_revoked_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX session_revoked_at_idx ON public.session USING btree (revoked_at);


--
-- Name: session_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX session_user_id_idx ON public.session USING btree (user_id);


--
-- Name: signature_audit_log_generated_report_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX signature_audit_log_generated_report_id_idx ON public.signature_audit_log USING btree (generated_report_id);


--
-- Name: signature_audit_log_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX signature_audit_log_user_id_idx ON public.signature_audit_log USING btree (user_id);


--
-- Name: subscription_execution_subscription_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscription_execution_subscription_id_idx ON public.subscription_execution USING btree (subscription_id);


--
-- Name: sync_conflict_author_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_conflict_author_idx ON public.sync_conflict USING btree (author_id, detected_at DESC);


--
-- Name: sync_conflict_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_conflict_entity_idx ON public.sync_conflict USING btree (entity_type, entity_id);


--
-- Name: sync_conflict_resolved_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_conflict_resolved_idx ON public.sync_conflict USING btree (resolved_at);


--
-- Name: sync_op_log_author_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_op_log_author_idx ON public.sync_op_log USING btree (author_id, applied_at DESC);


--
-- Name: sync_op_log_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_op_log_entity_idx ON public.sync_op_log USING btree (entity_type, entity_id, applied_at DESC);


--
-- Name: sync_op_log_result_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_op_log_result_idx ON public.sync_op_log USING btree (result);


--
-- Name: sync_telemetry_event_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_telemetry_event_name_idx ON public.sync_telemetry_event USING btree (event, occurred_at DESC);


--
-- Name: sync_telemetry_event_occurred_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_telemetry_event_occurred_idx ON public.sync_telemetry_event USING btree (occurred_at);


--
-- Name: sync_telemetry_event_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sync_telemetry_event_user_idx ON public.sync_telemetry_event USING btree (user_id, event, occurred_at DESC);


--
-- Name: system_browser_view_module_id_role_priority_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_browser_view_module_id_role_priority_idx ON public.system_browser_view USING btree (module_id, role, priority);


--
-- Name: system_log_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_log_action_type_idx ON public.system_log USING btree (action_type);


--
-- Name: system_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_log_created_at_idx ON public.system_log USING btree (created_at);


--
-- Name: system_log_endpoint_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_log_endpoint_idx ON public.system_log USING btree (endpoint);


--
-- Name: system_log_status_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_log_status_code_idx ON public.system_log USING btree (status_code);


--
-- Name: system_log_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_log_user_id_idx ON public.system_log USING btree (user_id);


--
-- Name: translation_change_change_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_change_change_type_idx ON public.translation_change USING btree (change_type);


--
-- Name: translation_change_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_change_created_at_idx ON public.translation_change USING btree (created_at);


--
-- Name: translation_change_key_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_change_key_id_created_at_idx ON public.translation_change USING btree (key_id, created_at);


--
-- Name: translation_key_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX translation_key_code_key ON public.translation_key USING btree (code);


--
-- Name: translation_key_is_orphaned_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_key_is_orphaned_idx ON public.translation_key USING btree (is_orphaned);


--
-- Name: translation_key_key_path_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX translation_key_key_path_key ON public.translation_key USING btree (key_path);


--
-- Name: translation_language_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX translation_language_code_key ON public.translation_language USING btree (code);


--
-- Name: translation_language_is_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_language_is_active_idx ON public.translation_language USING btree (is_active);


--
-- Name: translation_notification_is_read_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_notification_is_read_created_at_idx ON public.translation_notification USING btree (is_read, created_at);


--
-- Name: translation_value_key_id_language_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX translation_value_key_id_language_id_key ON public.translation_value USING btree (key_id, language_id);


--
-- Name: translation_value_language_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_value_language_id_status_idx ON public.translation_value USING btree (language_id, status);


--
-- Name: translation_value_needs_review_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_value_needs_review_idx ON public.translation_value USING btree (needs_review);


--
-- Name: translation_version_published_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_version_published_at_idx ON public.translation_version USING btree (published_at);


--
-- Name: translation_version_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX translation_version_status_idx ON public.translation_version USING btree (status);


--
-- Name: translation_version_version_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX translation_version_version_number_key ON public.translation_version USING btree (version_number);


--
-- Name: unified_application_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unified_application_log_created_at_idx ON public.unified_application_log USING btree (created_at);


--
-- Name: unified_application_log_level_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unified_application_log_level_idx ON public.unified_application_log USING btree (level);


--
-- Name: unified_application_log_module_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unified_application_log_module_action_type_idx ON public.unified_application_log USING btree (module, action_type);


--
-- Name: unified_application_log_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unified_application_log_user_id_idx ON public.unified_application_log USING btree (user_id);


--
-- Name: user_ai_settings_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_ai_settings_user_id_key ON public.user_ai_settings USING btree (user_id);


--
-- Name: user_browser_preset_user_id_module_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_browser_preset_user_id_module_id_idx ON public.user_browser_preset USING btree (user_id, module_id);


--
-- Name: user_certificate_serial_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_certificate_serial_number_key ON public.user_certificate USING btree (serial_number);


--
-- Name: user_certificate_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_certificate_status_idx ON public.user_certificate USING btree (status);


--
-- Name: user_certificate_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_certificate_user_id_idx ON public.user_certificate USING btree (user_id);


--
-- Name: user_email_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_email_trgm_idx ON public."user" USING gin (email public.gin_trgm_ops);


--
-- Name: user_first_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_first_name_trgm_idx ON public."user" USING gin (first_name public.gin_trgm_ops);


--
-- Name: user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_id ON public.role_mapping USING btree (user_id);


--
-- Name: user_id_map; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_id_map ON public.user_office USING btree (user_id);


--
-- Name: user_invitation_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_invitation_email_idx ON public.user_invitation USING btree (email);


--
-- Name: user_invitation_inviter_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_invitation_inviter_id_idx ON public.user_invitation USING btree (inviter_id);


--
-- Name: user_invitation_token_hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_invitation_token_hash_idx ON public.user_invitation USING btree (token_hash);


--
-- Name: user_last_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_last_name_trgm_idx ON public."user" USING gin (last_name public.gin_trgm_ops);


--
-- Name: user_login_log_action_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_login_log_action_type_idx ON public.user_login_log USING btree (action_type);


--
-- Name: user_login_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_login_log_created_at_idx ON public.user_login_log USING btree (created_at);


--
-- Name: user_login_log_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_login_log_user_id_idx ON public.user_login_log USING btree (user_id);


--
-- Name: user_soft_delete_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_soft_delete_created_at_idx ON public."user" USING btree (soft_delete, created_at DESC);


--
-- Name: user_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_status_idx ON public."user" USING btree (status);


--
-- Name: user_username_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_username_trgm_idx ON public."user" USING gin (username public.gin_trgm_ops);


--
-- Name: username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX username ON public."user" USING btree (username);


--
-- Name: username_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX username_email ON public."user" USING btree (username, email);


--
-- Name: activity_event activity_event_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event
    ADD CONSTRAINT activity_event_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.activity(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: activity_event activity_event_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event
    ADD CONSTRAINT activity_event_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: activity_event_specialist activity_event_specialist_activity_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event_specialist
    ADD CONSTRAINT activity_event_specialist_activity_event_id_fkey FOREIGN KEY (activity_event_id) REFERENCES public.activity_event(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: activity_event_specialist activity_event_specialist_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event_specialist
    ADD CONSTRAINT activity_event_specialist_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: address_book_relationship address_book_relationship_from_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address_book_relationship
    ADD CONSTRAINT address_book_relationship_from_id_fkey FOREIGN KEY (from_id) REFERENCES public.address_book(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: address_book_relationship address_book_relationship_to_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address_book_relationship
    ADD CONSTRAINT address_book_relationship_to_id_fkey FOREIGN KEY (to_id) REFERENCES public.address_book(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: alert_recipient alert_recipient_alert_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_recipient
    ADD CONSTRAINT alert_recipient_alert_id_fkey FOREIGN KEY (alert_id) REFERENCES public.alert(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: alert_user alert_user_alert_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_user
    ADD CONSTRAINT alert_user_alert_id_fkey FOREIGN KEY (alert_id) REFERENCES public.alert(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: alert alert_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert
    ADD CONSTRAINT alert_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: alert_user alert_user_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_user
    ADD CONSTRAINT alert_user_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: audit_access_log audit_access_log_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_access_log
    ADD CONSTRAINT audit_access_log_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: beneficiary beneficiary_assigned_worker_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary
    ADD CONSTRAINT beneficiary_assigned_worker_id_fkey FOREIGN KEY (assigned_worker_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: beneficiary_contact beneficiary_contact_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_contact
    ADD CONSTRAINT beneficiary_contact_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: beneficiary_form_assignment beneficiary_form_assignment_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_form_assignment
    ADD CONSTRAINT beneficiary_form_assignment_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: beneficiary_form_assignment beneficiary_form_assignment_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_form_assignment
    ADD CONSTRAINT beneficiary_form_assignment_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: beneficiary_form_assignment beneficiary_form_assignment_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_form_assignment
    ADD CONSTRAINT beneficiary_form_assignment_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: beneficiary_note beneficiary_note_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_note
    ADD CONSTRAINT beneficiary_note_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: beneficiary_note beneficiary_note_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary_note
    ADD CONSTRAINT beneficiary_note_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: beneficiary beneficiary_office_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beneficiary
    ADD CONSTRAINT beneficiary_office_id_fkey FOREIGN KEY (office_id) REFERENCES public.office(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: broadcast_recipient broadcast_recipient_broadcasting_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.broadcast_recipient
    ADD CONSTRAINT broadcast_recipient_broadcasting_id_fkey FOREIGN KEY (broadcasting_id) REFERENCES public.broadcasting(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: bug_report_assignment bug_report_assignment_assigned_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_assignment
    ADD CONSTRAINT bug_report_assignment_assigned_by_id_fkey FOREIGN KEY (assigned_by_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: bug_report_assignment bug_report_assignment_bug_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_assignment
    ADD CONSTRAINT bug_report_assignment_bug_report_id_fkey FOREIGN KEY (bug_report_id) REFERENCES public.bug_report(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: bug_report_comment bug_report_comment_bug_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_comment
    ADD CONSTRAINT bug_report_comment_bug_report_id_fkey FOREIGN KEY (bug_report_id) REFERENCES public.bug_report(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: bug_report_comment bug_report_comment_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_comment
    ADD CONSTRAINT bug_report_comment_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: bug_report bug_report_duplicate_of_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report
    ADD CONSTRAINT bug_report_duplicate_of_fkey FOREIGN KEY (duplicate_of) REFERENCES public.bug_report(id) ON DELETE SET NULL;


--
-- Name: bug_report_history bug_report_history_bug_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_history
    ADD CONSTRAINT bug_report_history_bug_report_id_fkey FOREIGN KEY (bug_report_id) REFERENCES public.bug_report(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: bug_report_history bug_report_history_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bug_report_history
    ADD CONSTRAINT bug_report_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: catalog_dependency catalog_dependency_child_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_dependency
    ADD CONSTRAINT catalog_dependency_child_id_fkey FOREIGN KEY (child_id) REFERENCES public.catalog(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: catalog_dependency catalog_dependency_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_dependency
    ADD CONSTRAINT catalog_dependency_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.catalog(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: catalog_item catalog_item_catalog_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_item
    ADD CONSTRAINT catalog_item_catalog_id_fkey FOREIGN KEY (catalog_id) REFERENCES public.catalog(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: catalog_item catalog_item_parent_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_item
    ADD CONSTRAINT catalog_item_parent_item_id_fkey FOREIGN KEY (parent_item_id) REFERENCES public.catalog_item(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: catalog catalog_parent_catalog_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog
    ADD CONSTRAINT catalog_parent_catalog_id_fkey FOREIGN KEY (parent_catalog_id) REFERENCES public.catalog(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: center_enrollment center_enrollment_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_enrollment
    ADD CONSTRAINT center_enrollment_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: center_enrollment center_enrollment_center_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_enrollment
    ADD CONSTRAINT center_enrollment_center_id_fkey FOREIGN KEY (center_id) REFERENCES public.center(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: center_required_doc center_required_doc_center_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_required_doc
    ADD CONSTRAINT center_required_doc_center_id_fkey FOREIGN KEY (center_id) REFERENCES public.center(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: center_required_doc center_required_doc_dms_def_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_required_doc
    ADD CONSTRAINT center_required_doc_dms_def_id_fkey FOREIGN KEY (dms_def_id) REFERENCES public.dms_def(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: center_service center_service_center_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_service
    ADD CONSTRAINT center_service_center_id_fkey FOREIGN KEY (center_id) REFERENCES public.center(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: center_service center_service_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.center_service
    ADD CONSTRAINT center_service_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.service(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: comms_log comms_log_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comms_log
    ADD CONSTRAINT comms_log_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.address_book(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: consent_acceptance consent_acceptance_agreement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_acceptance
    ADD CONSTRAINT consent_acceptance_agreement_id_fkey FOREIGN KEY (agreement_id) REFERENCES public.consent_agreement(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: consent_acceptance consent_acceptance_translation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_acceptance
    ADD CONSTRAINT consent_acceptance_translation_id_fkey FOREIGN KEY (translation_id) REFERENCES public.consent_translation(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: consent_agreement consent_agreement_created_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_agreement
    ADD CONSTRAINT consent_agreement_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: consent_agreement consent_agreement_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_agreement
    ADD CONSTRAINT consent_agreement_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.consent_agreement(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: consent_translation consent_translation_agreement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_translation
    ADD CONSTRAINT consent_translation_agreement_id_fkey FOREIGN KEY (agreement_id) REFERENCES public.consent_agreement(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: custom_query_definition custom_query_definition_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.custom_query_definition
    ADD CONSTRAINT custom_query_definition_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: dashboard dashboard_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dashboard
    ADD CONSTRAINT dashboard_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_import_row data_import_row_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_import_row
    ADD CONSTRAINT data_import_row_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.data_import_batch(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: data_import_template data_import_template_office_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_import_template
    ADD CONSTRAINT data_import_template_office_id_fkey FOREIGN KEY (office_id) REFERENCES public.office(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: data_import_template data_import_template_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_import_template
    ADD CONSTRAINT data_import_template_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: dms_log dms_log_user_ibfk_1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_log
    ADD CONSTRAINT dms_log_user_ibfk_1 FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: dms_version dms_version_dms_ibfk_1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms_version
    ADD CONSTRAINT dms_version_dms_ibfk_1 FOREIGN KEY (document_id) REFERENCES public.dms(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: donation donation_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donation
    ADD CONSTRAINT donation_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: donation_line donation_line_donation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donation_line
    ADD CONSTRAINT donation_line_donation_id_fkey FOREIGN KEY (donation_id) REFERENCES public.donation(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: donation_line donation_line_donation_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donation_line
    ADD CONSTRAINT donation_line_donation_item_id_fkey FOREIGN KEY (donation_item_id) REFERENCES public.donation_item(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: engagement engagement_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.engagement
    ADD CONSTRAINT engagement_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: engagement engagement_pathway_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.engagement
    ADD CONSTRAINT engagement_pathway_id_fkey FOREIGN KEY (pathway_id) REFERENCES public.pathway(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: enrollment_note enrollment_note_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_note
    ADD CONSTRAINT enrollment_note_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enrollment_note enrollment_note_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_note
    ADD CONSTRAINT enrollment_note_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.center_enrollment(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_component fe_component_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_component
    ADD CONSTRAINT fe_component_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.fe_project(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_form_version fe_form_version_form_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_form_version
    ADD CONSTRAINT fe_form_version_form_id_fkey FOREIGN KEY (form_id) REFERENCES public.fe_workbench_form(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_service fe_service_component_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_service
    ADD CONSTRAINT fe_service_component_id_fkey FOREIGN KEY (component_id) REFERENCES public.fe_component(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_service_form fe_service_form_form_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_service_form
    ADD CONSTRAINT fe_service_form_form_id_fkey FOREIGN KEY (form_id) REFERENCES public.fe_workbench_form(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_service_form fe_service_form_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_service_form
    ADD CONSTRAINT fe_service_form_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.fe_service(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_service fe_service_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_service
    ADD CONSTRAINT fe_service_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.fe_project(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_undo_log fe_undo_log_form_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_undo_log
    ADD CONSTRAINT fe_undo_log_form_id_fkey FOREIGN KEY (form_id) REFERENCES public.fe_workbench_form(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_workbench_form fe_workbench_form_component_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_workbench_form
    ADD CONSTRAINT fe_workbench_form_component_id_fkey FOREIGN KEY (component_id) REFERENCES public.fe_component(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: fe_workbench_form fe_workbench_form_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fe_workbench_form
    ADD CONSTRAINT fe_workbench_form_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.fe_project(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_access_token form_access_token_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_access_token
    ADD CONSTRAINT form_access_token_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_access_token form_access_token_form_standalone_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_access_token
    ADD CONSTRAINT form_access_token_form_standalone_id_fkey FOREIGN KEY (form_standalone_id) REFERENCES public.form_standalone(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_assignment form_assignment_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_assignment
    ADD CONSTRAINT form_assignment_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_assignment form_assignment_marketplace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_assignment
    ADD CONSTRAINT form_assignment_marketplace_id_fkey FOREIGN KEY (marketplace_id) REFERENCES public.form_marketplace(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_export_job form_export_job_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_export_job
    ADD CONSTRAINT form_export_job_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_field_value form_field_value_response_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_field_value
    ADD CONSTRAINT form_field_value_response_id_fkey FOREIGN KEY (response_id) REFERENCES public.form_response(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_marketplace form_marketplace_ai_duplicate_of_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_marketplace
    ADD CONSTRAINT form_marketplace_ai_duplicate_of_fkey FOREIGN KEY (ai_duplicate_of) REFERENCES public.form_marketplace(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: form_marketplace form_marketplace_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_marketplace
    ADD CONSTRAINT form_marketplace_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_marketplace form_marketplace_published_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_marketplace
    ADD CONSTRAINT form_marketplace_published_by_fkey FOREIGN KEY (published_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_page form_page_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_page
    ADD CONSTRAINT form_page_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_page form_page_form_standalone_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_page
    ADD CONSTRAINT form_page_form_standalone_id_fkey FOREIGN KEY (form_standalone_id) REFERENCES public.form_standalone(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: form_pivot_data_source form_pivot_data_source_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_pivot_data_source
    ADD CONSTRAINT form_pivot_data_source_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_pivot_meta form_pivot_meta_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_pivot_meta
    ADD CONSTRAINT form_pivot_meta_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_placement form_placement_form_standalone_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_placement
    ADD CONSTRAINT form_placement_form_standalone_id_fkey FOREIGN KEY (form_standalone_id) REFERENCES public.form_standalone(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_profile_config form_profile_config_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_profile_config
    ADD CONSTRAINT form_profile_config_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_response_amendment form_response_amendment_response_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_response_amendment
    ADD CONSTRAINT form_response_amendment_response_id_fkey FOREIGN KEY (response_id) REFERENCES public.form_response(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_response form_response_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_response
    ADD CONSTRAINT form_response_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_response form_response_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_response
    ADD CONSTRAINT form_response_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_schema_draft form_schema_draft_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_schema_draft
    ADD CONSTRAINT form_schema_draft_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_standalone form_standalone_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_standalone
    ADD CONSTRAINT form_standalone_created_by_fkey FOREIGN KEY (created_by) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: form_standalone form_standalone_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_standalone
    ADD CONSTRAINT form_standalone_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: form_template form_template_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.form_template
    ADD CONSTRAINT form_template_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.form_template_category(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: generated_report generated_report_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_report
    ADD CONSTRAINT generated_report_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.report_template_v2(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: indicator_field_binding indicator_field_binding_form_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicator_field_binding
    ADD CONSTRAINT indicator_field_binding_form_definition_id_fkey FOREIGN KEY (form_definition_id) REFERENCES public.form_definition(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: indicator_field_binding indicator_field_binding_indicator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicator_field_binding
    ADD CONSTRAINT indicator_field_binding_indicator_id_fkey FOREIGN KEY (indicator_id) REFERENCES public.indicator(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: indicator_field_binding indicator_field_binding_scale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicator_field_binding
    ADD CONSTRAINT indicator_field_binding_scale_id_fkey FOREIGN KEY (scale_id) REFERENCES public.measurement_scale(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: indicator indicator_scale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicator
    ADD CONSTRAINT indicator_scale_id_fkey FOREIGN KEY (scale_id) REFERENCES public.measurement_scale(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: internal_message internal_message_from_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_message
    ADD CONSTRAINT internal_message_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: internal_message internal_message_to_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_message
    ADD CONSTRAINT internal_message_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: library_attachment library_attachment_library_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_attachment
    ADD CONSTRAINT library_attachment_library_id_fkey FOREIGN KEY (library_id) REFERENCES public.library(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: library_favorite library_favorite_library_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_favorite
    ADD CONSTRAINT library_favorite_library_id_fkey FOREIGN KEY (library_id) REFERENCES public.library(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: library_file_version library_file_version_library_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_file_version
    ADD CONSTRAINT library_file_version_library_id_fkey FOREIGN KEY (library_id) REFERENCES public.library(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: library_log library_log_library_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_log
    ADD CONSTRAINT library_log_library_id_fkey FOREIGN KEY (library_id) REFERENCES public.library(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: library_progress library_progress_library_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_progress
    ADD CONSTRAINT library_progress_library_id_fkey FOREIGN KEY (library_id) REFERENCES public.library(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: library_upload_session library_upload_session_library_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.library_upload_session
    ADD CONSTRAINT library_upload_session_library_id_fkey FOREIGN KEY (library_id) REFERENCES public.library(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: measurement measurement_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.measurement
    ADD CONSTRAINT measurement_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: measurement measurement_indicator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.measurement
    ADD CONSTRAINT measurement_indicator_id_fkey FOREIGN KEY (indicator_id) REFERENCES public.indicator(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: measurement measurement_scale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.measurement
    ADD CONSTRAINT measurement_scale_id_fkey FOREIGN KEY (scale_id) REFERENCES public.measurement_scale(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: notification notification_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: office_ai_settings office_ai_settings_cap_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_ai_settings
    ADD CONSTRAINT office_ai_settings_cap_key_fkey FOREIGN KEY (cap_key) REFERENCES public.ai_capability(key) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: office_center office_center_center_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_center
    ADD CONSTRAINT office_center_center_id_fkey FOREIGN KEY (center_id) REFERENCES public.center(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: office_center office_center_office_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_center
    ADD CONSTRAINT office_center_office_id_fkey FOREIGN KEY (office_id) REFERENCES public.office(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: office office_office_dependency_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office
    ADD CONSTRAINT office_office_dependency_id_fkey FOREIGN KEY (office_dependency_id) REFERENCES public.office(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: passkey_challenge passkey_challenge_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passkey_challenge
    ADD CONSTRAINT passkey_challenge_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE RESTRICT ON DELETE CASCADE;


--
-- Name: passkey_credential passkey_credential_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passkey_credential
    ADD CONSTRAINT passkey_credential_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE RESTRICT ON DELETE CASCADE;


--
-- Name: passkey_recovery_request passkey_recovery_request_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passkey_recovery_request
    ADD CONSTRAINT passkey_recovery_request_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE RESTRICT ON DELETE CASCADE;


--
-- Name: password_reset_token password_reset_token_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT password_reset_token_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: person_account person_account_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account
    ADD CONSTRAINT person_account_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: person_account_magic_link person_account_magic_link_person_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account_magic_link
    ADD CONSTRAINT person_account_magic_link_person_account_id_fkey FOREIGN KEY (person_account_id) REFERENCES public.person_account(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: person_account_otp person_account_otp_person_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_account_otp
    ADD CONSTRAINT person_account_otp_person_account_id_fkey FOREIGN KEY (person_account_id) REFERENCES public.person_account(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_assistant_log portal_assistant_log_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_assistant_log
    ADD CONSTRAINT portal_assistant_log_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_calendar_event portal_calendar_event_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_calendar_event
    ADD CONSTRAINT portal_calendar_event_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_certificate portal_certificate_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_certificate
    ADD CONSTRAINT portal_certificate_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_email_verification portal_email_verification_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_email_verification
    ADD CONSTRAINT portal_email_verification_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_emergency_contact portal_emergency_contact_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_emergency_contact
    ADD CONSTRAINT portal_emergency_contact_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_invitation portal_invitation_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_invitation
    ADD CONSTRAINT portal_invitation_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_library_favorite portal_library_favorite_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_library_favorite
    ADD CONSTRAINT portal_library_favorite_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_library_favorite portal_library_favorite_library_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_library_favorite
    ADD CONSTRAINT portal_library_favorite_library_item_id_fkey FOREIGN KEY (library_item_id) REFERENCES public.portal_library_item(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_notification portal_notification_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_notification
    ADD CONSTRAINT portal_notification_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_password_reset portal_password_reset_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_password_reset
    ADD CONSTRAINT portal_password_reset_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_support_ticket portal_support_ticket_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_support_ticket
    ADD CONSTRAINT portal_support_ticket_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: portal_support_ticket_message portal_support_ticket_message_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portal_support_ticket_message
    ADD CONSTRAINT portal_support_ticket_message_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.portal_support_ticket(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: push_subscription push_subscription_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscription
    ADD CONSTRAINT push_subscription_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: refresh_token refresh_token_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_token
    ADD CONSTRAINT refresh_token_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: report_signature report_signature_generated_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_signature
    ADD CONSTRAINT report_signature_generated_report_id_fkey FOREIGN KEY (generated_report_id) REFERENCES public.generated_report(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: report_template_version report_template_version_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_template_version
    ADD CONSTRAINT report_template_version_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.report_template_v2(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: retention_audit_log retention_audit_log_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.retention_audit_log
    ADD CONSTRAINT retention_audit_log_policy_id_fkey FOREIGN KEY (policy_id) REFERENCES public.retention_policy(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: role_mapping role_mapping_ibfk_1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping
    ADD CONSTRAINT role_mapping_ibfk_1 FOREIGN KEY (role_id) REFERENCES public.role(id) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: role_mapping role_mapping_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping
    ADD CONSTRAINT role_mapping_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: scale_option scale_option_scale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scale_option
    ADD CONSTRAINT scale_option_scale_id_fkey FOREIGN KEY (scale_id) REFERENCES public.measurement_scale(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: service_activity service_activity_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_activity
    ADD CONSTRAINT service_activity_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.activity(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: service_activity service_activity_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_activity
    ADD CONSTRAINT service_activity_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.service(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: service_required_doc service_required_doc_dms_def_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_required_doc
    ADD CONSTRAINT service_required_doc_dms_def_id_fkey FOREIGN KEY (dms_def_id) REFERENCES public.dms_def(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: service_required_doc service_required_doc_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_required_doc
    ADD CONSTRAINT service_required_doc_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.service(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: session session_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.beneficiary(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: session session_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: subscription_execution subscription_execution_subscription_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscription_execution
    ADD CONSTRAINT subscription_execution_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.report_subscription(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: translation_change translation_change_key_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_change
    ADD CONSTRAINT translation_change_key_id_fkey FOREIGN KEY (key_id) REFERENCES public.translation_key(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: translation_change translation_change_language_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_change
    ADD CONSTRAINT translation_change_language_id_fkey FOREIGN KEY (language_id) REFERENCES public.translation_language(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: translation_value translation_value_key_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_value
    ADD CONSTRAINT translation_value_key_id_fkey FOREIGN KEY (key_id) REFERENCES public.translation_key(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: translation_value translation_value_language_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.translation_value
    ADD CONSTRAINT translation_value_language_id_fkey FOREIGN KEY (language_id) REFERENCES public.translation_language(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: user_ai_settings user_ai_settings_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_ai_settings
    ADD CONSTRAINT user_ai_settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: dms user_dms_ibfk_1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dms
    ADD CONSTRAINT user_dms_ibfk_1 FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_office user_office_ibfk_1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_office
    ADD CONSTRAINT user_office_ibfk_1 FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: user_office user_office_ibfk_2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_office
    ADD CONSTRAINT user_office_ibfk_2 FOREIGN KEY (office_id) REFERENCES public.office(id) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: user_theme_preference user_theme_preference_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_theme_preference
    ADD CONSTRAINT user_theme_preference_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


