-- migrate:up
CREATE TABLE if not exists isos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE -- Ej. 'NOM-012-SCFI-1994 DEL SGC'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists departments ( 
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL unique 
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists administrative_units ( 
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists funding_sources (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists measurement_units (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists budget_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, 
    code VARCHAR(10) NOT NULL UNIQUE, 
    name VARCHAR(255) NOT null 
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS components (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    administrative_unit_id INT UNSIGNED NOT NULL,
    FOREIGN KEY (administrative_unit_id) REFERENCES administrative_units(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activities (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    component_id INT UNSIGNED NOT NULL,
    code VARCHAR(10) NOT NULL,
    name VARCHAR(255) NOT NULL,
    FOREIGN KEY (component_id) REFERENCES components(id) ON DELETE RESTRICT,
    UNIQUE KEY uq_activity_component_code (component_id, code),
    UNIQUE KEY uq_activity_id_component (id, component_id) -- destino de la FK compuesta de request_components
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    clerk_id VARCHAR(100) COLLATE utf8mb4_bin NOT NULL UNIQUE,
    department_id INT UNSIGNED NOT NULL,
    component_id INT UNSIGNED NULL,
    title VARCHAR(30) NULL,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    profile_sync_pending BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_component (component_id), -- un componente solo tiene un líder
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT,
    FOREIGN KEY (component_id) REFERENCES components(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL UNIQUE,
    requires_activities BOOLEAN NOT NULL DEFAULT FALSE,
    requires_component BOOLEAN NOT NULL DEFAULT FALSE -- AGREGADO
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
    user_id CHAR(36) NOT NULL,
    role_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, role_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists user_activities (
    user_id CHAR(36) NOT NULL,
    activity_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, activity_id),
    UNIQUE KEY uq_user_activities_activity (activity_id), -- una actividad solo tiene un líder
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- AGREGADO: Tabla de invitaciones
CREATE TABLE IF NOT EXISTS invitations (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    clerk_invitation_id VARCHAR(100) NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    department_id INT UNSIGNED NOT NULL,
    component_id INT UNSIGNED NULL,
    title VARCHAR(30) NOT NULL,
    role_ids JSON NOT NULL,
    activity_ids JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (department_id) REFERENCES departments(id),
    FOREIGN KEY (component_id) REFERENCES components(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS providers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    rfc VARCHAR(13) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    phone VARCHAR(25) NULL,
    email VARCHAR(254) NULL,
    bank VARCHAR(100) NULL,
    clabe VARCHAR(25) NULL,
    tax_street_type VARCHAR(60) NOT NULL,
    tax_street VARCHAR(150) NOT NULL,
    tax_exterior_number VARCHAR(40) NOT NULL,
    tax_interior_number VARCHAR(40) NOT NULL,
    tax_settlement_type VARCHAR(60) NOT NULL,
    tax_settlement VARCHAR(120) NOT NULL,
    tax_locality_code VARCHAR(20) NOT NULL,
    tax_locality VARCHAR(120) NOT NULL,
    tax_municipality_code VARCHAR(20) NOT NULL,
    tax_municipality VARCHAR(120) NOT NULL,
    tax_state_code VARCHAR(20) NOT NULL,
    tax_state VARCHAR(120) NOT NULL,
    tax_postal_code VARCHAR(5) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_providers_name (name),
    KEY idx_providers_active (is_active),
    CONSTRAINT chk_providers_tax_postal_code CHECK (tax_postal_code REGEXP '^[0-9]{1,5}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE if not exists purchase_requests (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    parent_request_id CHAR(36) NULL,
    -- El número de solicitud se reinicia cada año; el folio lo muestra con al
    -- menos 3 dígitos (001, 002, ..., 1000) y el subfolio como 001-1.
    request_year SMALLINT UNSIGNED NOT NULL,
    request_number INT UNSIGNED NOT NULL,
    segment_number SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    folio VARCHAR(20) GENERATED ALWAYS AS (
      CONCAT(
        IF(request_number < 100, LPAD(request_number, 3, '0'), request_number),
        IF(segment_number = 0, '', CONCAT('-', segment_number))
      )
    ) STORED,
    requested_by CHAR(36) NOT NULL,
        department_id INT UNSIGNED NULL,
    -- Estados y transiciones: docs/BUSINESS_RULES.md (sección 5)
    status ENUM(
      'SOLICITADO',
      'APRUEBA_LIDER',
      'RECHAZA_LIDER',
      'AUTORIZA_SUFICIENCIA',
      'RECHAZA_SUFICIENCIA',
      'EN_REVISION_RECURSOS',
      'RECHAZA_RECURSOS',
      'PENDIENTE_APROBACION_SUFICIENCIA',
      'APRUEBA_SUFICIENCIA',
      'AUTORIZA_ORDEN_COMPRA',
      'RECHAZA_SUFICIENCIA_FINAL',
      'FINALIZADA'
    ) NOT NULL DEFAULT 'SOLICITADO',
    purchase_type ENUM('COMPRA_MOSTRADOR', 'COMPRA_ADJ_DIRECTA', 'COMPRA_LICITACION', 'COMPRA_INVITACION') NULL,
    awarded_provider_id INT UNSIGNED NULL,
    justification TEXT NOT NULL,
    total_amount_estimated DECIMAL(14,4) NOT NULL DEFAULT 0, 
    final_subtotal DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    final_iva DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    final_retention_iva DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    final_retention_isr DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    total_amount_final DECIMAL(14,4) NOT NULL DEFAULT 0,     
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pr_number_segment (request_year, request_number, segment_number),
    UNIQUE KEY uq_pr_folio (request_year, folio),
    KEY idx_pr_parent (parent_request_id),
    KEY idx_pr_awarded_provider (awarded_provider_id),
    KEY idx_pr_status_type (status, purchase_type),
    KEY idx_pr_created_at (created_at),
    CONSTRAINT chk_pr_total_estimated CHECK (total_amount_estimated >= 0),
    CONSTRAINT chk_pr_total_final CHECK (total_amount_final >= 0),
    CONSTRAINT chk_pr_segment_parent CHECK (
      (parent_request_id IS NULL AND segment_number = 0)
      OR (parent_request_id IS NOT NULL AND segment_number > 0)
    ),
    CONSTRAINT chk_pr_final_subtotal CHECK (final_subtotal >= 0),
    CONSTRAINT chk_pr_final_iva CHECK (final_iva >= 0),
    CONSTRAINT chk_pr_final_retention_iva CHECK (final_retention_iva >= 0),
    CONSTRAINT chk_pr_final_retention_isr CHECK (final_retention_isr >= 0),
    CONSTRAINT fk_pr_parent FOREIGN KEY (parent_request_id) REFERENCES purchase_requests(id) ON DELETE RESTRICT,
    CONSTRAINT fk_pr_awarded_provider FOREIGN KEY (awarded_provider_id) REFERENCES providers(id) ON DELETE RESTRICT,
        FOREIGN KEY (requested_by) REFERENCES users(id),
    CONSTRAINT fk_pr_department FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_request_isos (
    purchase_request_id CHAR(36) NOT NULL,
    iso_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (purchase_request_id, iso_id),
    FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (iso_id) REFERENCES isos(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_components (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL,
    component_id INT UNSIGNED NOT NULL,
    activity_id INT UNSIGNED NOT NULL,
    funding_source_id INT UNSIGNED NOT NULL,
    estimated_amount DECIMAL(14,4) NOT NULL,
    final_amount DECIMAL(14,4) NOT NULL DEFAULT 0,
    leader_id CHAR(36) NOT NULL, -- líder de la actividad, fijado al crear la solicitud
    leader_status ENUM('PENDIENTE', 'APROBADO', 'RECHAZADO') NOT NULL DEFAULT 'PENDIENTE',
    leader_decided_at TIMESTAMP NULL,
    UNIQUE KEY uq_request_component_activity_funding (purchase_request_id, component_id, activity_id, funding_source_id),
    KEY idx_rc_leader (leader_id),
    CONSTRAINT chk_rc_estimated CHECK (estimated_amount >= 0),
    CONSTRAINT chk_rc_final     CHECK (final_amount     >= 0),
    FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_rc_component FOREIGN KEY (component_id) REFERENCES components(id),
    -- la actividad tiene que pertenecer al componente de la fila
    CONSTRAINT fk_rc_activity_component FOREIGN KEY (activity_id, component_id) REFERENCES activities(id, component_id),
    CONSTRAINT fk_rc_funding_source FOREIGN KEY (funding_source_id) REFERENCES funding_sources(id),
    CONSTRAINT fk_rc_leader FOREIGN KEY (leader_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS product_items (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL,
    budget_item_id INT UNSIGNED NOT NULL,
    measurement_unit_id INT UNSIGNED NOT NULL,
    quantity DECIMAL(10,2) NOT NULL,
    description VARCHAR(5000) NOT NULL,
    estimated_unit_price DECIMAL(10,4) NOT NULL,
    estimated_amount DECIMAL(14,4) NOT NULL,
    final_amount DECIMAL(14,4) NOT NULL DEFAULT 0,
    position SMALLINT UNSIGNED NOT NULL, -- orden en que lo capturó el solicitante (0, 1, 2…)
    UNIQUE KEY uq_product_item_position (purchase_request_id, position),
    CONSTRAINT chk_pi_quantity CHECK (quantity > 0 AND quantity <= 99999.99),
    CONSTRAINT chk_pi_unit_price CHECK (estimated_unit_price BETWEEN 0.0001 AND 999999.9999),
    CONSTRAINT chk_pi_estimated CHECK (
      estimated_amount > 0 AND estimated_amount = ROUND(quantity * estimated_unit_price, 4)
    ),
    CONSTRAINT chk_pi_final     CHECK (final_amount     >= 0),
    FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (budget_item_id) REFERENCES budget_items(id),
    FOREIGN KEY (measurement_unit_id) REFERENCES measurement_units(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Una fila por cada decisión (aprobar / rechazar). Nunca se borra.
CREATE TABLE IF NOT EXISTS purchase_request_history (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL,
    request_component_id CHAR(36) NULL, -- obligatorio en decisiones de líder, NULL en las demás
    status_before ENUM(
      'SOLICITADO', 'APRUEBA_LIDER', 'RECHAZA_LIDER', 'AUTORIZA_SUFICIENCIA', 'RECHAZA_SUFICIENCIA',
      'EN_REVISION_RECURSOS', 'RECHAZA_RECURSOS', 'PENDIENTE_APROBACION_SUFICIENCIA',
      'APRUEBA_SUFICIENCIA', 'AUTORIZA_ORDEN_COMPRA', 'RECHAZA_SUFICIENCIA_FINAL', 'FINALIZADA'
    ) NOT NULL,
    status_after ENUM(
      'SOLICITADO', 'APRUEBA_LIDER', 'RECHAZA_LIDER', 'AUTORIZA_SUFICIENCIA', 'RECHAZA_SUFICIENCIA',
      'EN_REVISION_RECURSOS', 'RECHAZA_RECURSOS', 'PENDIENTE_APROBACION_SUFICIENCIA',
      'APRUEBA_SUFICIENCIA', 'AUTORIZA_ORDEN_COMPRA', 'RECHAZA_SUFICIENCIA_FINAL', 'FINALIZADA'
    ) NULL, -- NULL si la decisión no cambió el estado de la solicitud
    decision ENUM('APROBADO', 'RECHAZADO', 'REENVIADO') NOT NULL,
    user_id CHAR(36) NOT NULL, -- quien registra la decisión en el sistema
    signer_name VARCHAR(150) NULL, -- solo en capturas de firmas físicas
    justification TEXT NULL,
    -- microsegundos: dos decisiones en el mismo segundo conservan su orden
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    KEY idx_prh_request (purchase_request_id, created_at),
    CONSTRAINT chk_prh_rejection_justified CHECK (
      decision <> 'RECHAZADO' OR (justification IS NOT NULL AND TRIM(justification) <> '')
    ),
    FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (request_component_id) REFERENCES request_components(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comparative_charts (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL UNIQUE,
    chart_date DATE NOT NULL,
    awarded_provider_id INT UNSIGNED NOT NULL,
    highest_score TINYINT UNSIGNED NOT NULL,
    awarded_justification TEXT NULL,
    delivery_date DATE NULL,
    created_by CHAR(36) NOT NULL,
    updated_by CHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_cc_awarded_provider (awarded_provider_id),
    KEY idx_cc_created_by (created_by),
    KEY idx_cc_updated_by (updated_by),
    CONSTRAINT chk_cc_highest_score CHECK (highest_score BETWEEN 0 AND 45),
    CONSTRAINT fk_cc_purchase_request FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_cc_awarded_provider FOREIGN KEY (awarded_provider_id) REFERENCES providers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_cc_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_cc_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comparative_chart_providers (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    comparative_chart_id CHAR(36) NOT NULL,
    provider_id INT UNSIGNED NOT NULL,
    position TINYINT UNSIGNED NOT NULL,
    subtotal DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    iva DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    retention_iva DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    retention_isr DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    total DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    total_score TINYINT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_ccp_chart_provider (comparative_chart_id, provider_id),
    UNIQUE KEY uq_ccp_chart_position (comparative_chart_id, position),
    KEY idx_ccp_provider (provider_id),
    CONSTRAINT chk_ccp_position CHECK (position BETWEEN 1 AND 3),
    CONSTRAINT chk_ccp_subtotal CHECK (subtotal >= 0),
    CONSTRAINT chk_ccp_iva CHECK (iva >= 0),
    CONSTRAINT chk_ccp_retention_iva CHECK (retention_iva >= 0),
    CONSTRAINT chk_ccp_retention_isr CHECK (retention_isr >= 0),
    CONSTRAINT chk_ccp_total CHECK (total >= 0),
    CONSTRAINT chk_ccp_total_score CHECK (total_score BETWEEN 0 AND 45),
    CONSTRAINT fk_ccp_comparative_chart FOREIGN KEY (comparative_chart_id) REFERENCES comparative_charts(id) ON DELETE CASCADE,
    CONSTRAINT fk_ccp_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comparative_chart_items (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    comparative_chart_provider_id CHAR(36) NOT NULL,
    product_item_id CHAR(36) NOT NULL,
    unit_cost DECIMAL(14,4) NULL,
    total_cost DECIMAL(14,4) NULL,
    UNIQUE KEY uq_cci_chart_provider_product (comparative_chart_provider_id, product_item_id),
    KEY idx_cci_product_item (product_item_id),
    CONSTRAINT chk_cci_unit_cost CHECK (unit_cost IS NULL OR unit_cost BETWEEN 0 AND 999999.9999),
    CONSTRAINT chk_cci_total_cost CHECK (total_cost IS NULL OR total_cost >= 0),
    CONSTRAINT chk_cci_quoted_pair CHECK ((unit_cost IS NULL AND total_cost IS NULL) OR (unit_cost IS NOT NULL AND total_cost IS NOT NULL)),
    CONSTRAINT fk_cci_chart_provider FOREIGN KEY (comparative_chart_provider_id) REFERENCES comparative_chart_providers(id) ON DELETE CASCADE,
    CONSTRAINT fk_cci_product_item FOREIGN KEY (product_item_id) REFERENCES product_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comparative_chart_evaluations (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    comparative_chart_provider_id CHAR(36) NOT NULL,
    criterion ENUM('PRECIO', 'TIEMPO_ENTREGA', 'TIEMPO_RESPUESTA', 'FINANCIAMIENTO', 'GARANTIA') NOT NULL,
    score TINYINT UNSIGNED NOT NULL,
    observation VARCHAR(500) NOT NULL,
    UNIQUE KEY uq_cce_chart_provider_criterion (comparative_chart_provider_id, criterion),
    CONSTRAINT chk_cce_score CHECK (score BETWEEN 0 AND 9),
    CONSTRAINT chk_cce_observation CHECK (TRIM(observation) <> ''),
    CONSTRAINT fk_cce_chart_provider FOREIGN KEY (comparative_chart_provider_id) REFERENCES comparative_chart_providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS technical_annexes (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL,
    educational_program VARCHAR(150) NULL,
    project_code VARCHAR(100) NULL,
    project_name VARCHAR(255) NULL,
    resource_schedule_month CHAR(7) NULL,
    subtotal DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    iva DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    total DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    created_by CHAR(36) NOT NULL,
    updated_by CHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ta_purchase_request (purchase_request_id),
    KEY idx_ta_created_by (created_by),
    KEY idx_ta_updated_by (updated_by),
    KEY idx_ta_updated_at (updated_at),
    CONSTRAINT chk_ta_educational_program CHECK (
      educational_program IS NULL OR TRIM(educational_program) <> ''
    ),
    CONSTRAINT chk_ta_project_code CHECK (
      project_code IS NULL OR TRIM(project_code) <> ''
    ),
    CONSTRAINT chk_ta_project_name CHECK (
      project_name IS NULL OR TRIM(project_name) <> ''
    ),
    CONSTRAINT chk_ta_resource_schedule_month CHECK (
      resource_schedule_month IS NULL
      OR resource_schedule_month REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$'
    ),
    CONSTRAINT chk_ta_subtotal CHECK (subtotal > 0),
    CONSTRAINT chk_ta_iva CHECK (iva >= 0),
    CONSTRAINT chk_ta_total CHECK (total >= 0),
    CONSTRAINT fk_ta_purchase_request FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_ta_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_ta_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS technical_annex_items (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    technical_annex_id CHAR(36) NOT NULL,
    product_item_id CHAR(36) NULL,
    request_component_id CHAR(36) NULL,
    position SMALLINT UNSIGNED NOT NULL,
    budget_item_code VARCHAR(20) NOT NULL,
    quantity DECIMAL(10,2) NOT NULL,
    measurement_unit_name VARCHAR(100) NOT NULL,
    component_code VARCHAR(20) NOT NULL,
    activity_code VARCHAR(20) NOT NULL,
    administrative_unit_code VARCHAR(20) NOT NULL,
    funding_source_code VARCHAR(20) NOT NULL,
    funding_source_name VARCHAR(150) NOT NULL,
    source_folio VARCHAR(32) NULL,
    technical_specifications VARCHAR(5000) NOT NULL,
    unit_price DECIMAL(14,4) NOT NULL,
    amount DECIMAL(14,4) NOT NULL,
    UNIQUE KEY uq_tai_annex_product_component (technical_annex_id, product_item_id, request_component_id),
    KEY idx_tai_product_item (product_item_id),
    KEY idx_tai_request_component (request_component_id),
    CONSTRAINT chk_tai_specifications CHECK (TRIM(technical_specifications) <> ''),
    CONSTRAINT chk_tai_quantity CHECK (quantity > 0 AND quantity <= 99999.99),
    CONSTRAINT chk_tai_unit_price CHECK (unit_price >= 0),
    CONSTRAINT chk_tai_amount CHECK (amount >= 0),
    CONSTRAINT fk_tai_technical_annex FOREIGN KEY (technical_annex_id) REFERENCES technical_annexes(id) ON DELETE CASCADE,
    CONSTRAINT fk_tai_product_item FOREIGN KEY (product_item_id) REFERENCES product_items(id) ON DELETE SET NULL,
    CONSTRAINT fk_tai_request_component FOREIGN KEY (request_component_id) REFERENCES request_components(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Orden de compra: una por solicitud aprobada (APRUEBA_SUFICIENCIA).
-- Copia los datos del proveedor y de los renglones para que la orden emitida
-- no cambie si después se edita el catálogo o la solicitud.
CREATE TABLE IF NOT EXISTS purchase_orders (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL,
    order_date DATE NOT NULL,
    procedure_number VARCHAR(20) NOT NULL,
    provider_id INT UNSIGNED NOT NULL,
    provider_name VARCHAR(255) NOT NULL,
    provider_rfc VARCHAR(13) NOT NULL,
    provider_address VARCHAR(1000) NULL,
    provider_phone VARCHAR(25) NULL,
    provider_email VARCHAR(254) NULL,
    delivery_address VARCHAR(500) NOT NULL,
    delivery_date DATE NOT NULL,
    subtotal DECIMAL(14,4) NOT NULL,
    iva DECIMAL(14,4) NOT NULL,
    retention_iva DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    retention_isr DECIMAL(14,4) NOT NULL DEFAULT 0.00,
    total DECIMAL(14,4) NOT NULL,
    created_by CHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_po_purchase_request (purchase_request_id),
    KEY idx_po_provider (provider_id),
    KEY idx_po_created_by (created_by),
    KEY idx_po_created_at (created_at),
    CONSTRAINT chk_po_delivery_address CHECK (TRIM(delivery_address) <> ''),
    CONSTRAINT chk_po_subtotal CHECK (subtotal >= 0),
    CONSTRAINT chk_po_iva CHECK (iva >= 0),
    CONSTRAINT chk_po_retention_iva CHECK (retention_iva >= 0),
    CONSTRAINT chk_po_retention_isr CHECK (retention_isr >= 0),
    CONSTRAINT chk_po_total CHECK (total >= 0),
    CONSTRAINT fk_po_purchase_request FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_po_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_po_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_order_items (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_order_id CHAR(36) NOT NULL,
    product_item_id CHAR(36) NOT NULL,
    position SMALLINT UNSIGNED NOT NULL,
    budget_item_code VARCHAR(20) NOT NULL,
    description VARCHAR(5000) NOT NULL,
    measurement_unit_name VARCHAR(100) NOT NULL,
    quantity DECIMAL(10,2) NOT NULL,
    unit_price DECIMAL(14,4) NOT NULL,
    amount DECIMAL(14,4) NOT NULL,
    UNIQUE KEY uq_poi_order_position (purchase_order_id, position),
    UNIQUE KEY uq_poi_order_product (purchase_order_id, product_item_id),
    KEY idx_poi_product_item (product_item_id),
    CONSTRAINT chk_poi_quantity CHECK (quantity > 0 AND quantity <= 99999.99),
    CONSTRAINT chk_poi_unit_price CHECK (unit_price >= 0),
    CONSTRAINT chk_poi_amount CHECK (amount >= 0),
    CONSTRAINT fk_poi_purchase_order FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_poi_product_item FOREIGN KEY (product_item_id) REFERENCES product_items(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Datos del RAAS que Recursos Materiales captura a mano por solicitud
-- (docs/BUSINESS_RULES.md, sección 17). Las demás columnas salen del sistema.
CREATE TABLE IF NOT EXISTS raas_entries (
    id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    purchase_request_id CHAR(36) NOT NULL,
    -- Clave presupuestal (D a H)
    budget_branch VARCHAR(255) NULL,
    budget_unit VARCHAR(255) NULL,
    budget_category VARCHAR(255) NULL,
    expense_object VARCHAR(255) NULL,
    budget_project VARCHAR(255) NULL,
    -- Contrato (I a N, AZ y BA)
    authorization_letter_number VARCHAR(255) NULL,
    contract_number VARCHAR(255) NULL,
    contract_date DATE NULL,
    validity_start_date DATE NULL,
    validity_end_date DATE NULL,
    legal_representative VARCHAR(255) NULL,
    contract_signing_date DATE NULL,
    contract_expiration_date DATE NULL,
    -- Factura (AL y AO a AR)
    payment_method ENUM('PPD', 'PUE') NULL,
    invoice_date DATE NULL,
    invoice_folio VARCHAR(255) NULL,
    invoice_number VARCHAR(255) NULL,
    invoice_fiscal_folio VARCHAR(255) NULL,
    -- Entregas (AY y BB)
    financial_resources_delivery_date DATE NULL,
    goods_delivery_date DATE NULL,
    -- Anticipo, pago y cuenta bancaria del ITSOEH (BC, BD, BG y BH); el
    -- subtotal y el monto del pago (BE y BF) salen del monto final.
    advance_amount DECIMAL(14,4) NULL,
    payment_policy VARCHAR(255) NULL,
    payment_date DATE NULL,
    institute_bank_account VARCHAR(255) NULL,
    -- Penalización y garantías (BI a BM)
    penalty_percentage DECIMAL(5,2) NULL,
    penalty_amount DECIMAL(14,4) NULL,
    advance_guarantee_amount DECIMAL(14,4) NULL,
    hidden_defects_guarantee_amount DECIMAL(14,4) NULL,
    performance_guarantee_amount DECIMAL(14,4) NULL,
    -- Presupuesto (BN a BP): casillas; sin marcar es que aún no.
    committed BOOLEAN NOT NULL DEFAULT FALSE,
    accrued BOOLEAN NOT NULL DEFAULT FALSE,
    paid BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by CHAR(36) NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_re_purchase_request (purchase_request_id),
    KEY idx_re_updated_by (updated_by),
    CONSTRAINT chk_re_advance_amount CHECK (advance_amount >= 0),
    CONSTRAINT chk_re_penalty_percentage CHECK (penalty_percentage BETWEEN 0 AND 100),
    CONSTRAINT chk_re_penalty_amount CHECK (penalty_amount >= 0),
    CONSTRAINT chk_re_advance_guarantee_amount CHECK (advance_guarantee_amount >= 0),
    CONSTRAINT chk_re_hidden_defects_guarantee_amount CHECK (hidden_defects_guarantee_amount >= 0),
    CONSTRAINT chk_re_performance_guarantee_amount CHECK (performance_guarantee_amount >= 0),
    CONSTRAINT fk_re_purchase_request FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_re_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- migrate:down

DROP TABLE IF EXISTS raas_entries;
DROP TABLE IF EXISTS purchase_order_items;
DROP TABLE IF EXISTS purchase_orders;
DROP TABLE IF EXISTS technical_annex_items;
DROP TABLE IF EXISTS technical_annexes;
DROP TABLE IF EXISTS comparative_chart_evaluations;
DROP TABLE IF EXISTS comparative_chart_items;
DROP TABLE IF EXISTS comparative_chart_providers;
DROP TABLE IF EXISTS comparative_charts;
DROP TABLE IF EXISTS purchase_request_history;
DROP TABLE IF EXISTS product_items;
DROP TABLE IF EXISTS request_components;
DROP TABLE IF EXISTS purchase_request_isos;
DROP TABLE IF EXISTS purchase_requests;
DROP TABLE IF EXISTS providers;
DROP TABLE IF EXISTS invitations;
DROP TABLE IF EXISTS user_activities;
DROP TABLE IF EXISTS user_roles;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS activities;
DROP TABLE IF EXISTS components;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS budget_items;
DROP TABLE IF EXISTS measurement_units;
DROP TABLE IF EXISTS funding_sources;
DROP TABLE IF EXISTS administrative_units;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS isos;
