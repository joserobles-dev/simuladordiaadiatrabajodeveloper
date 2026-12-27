<?php
declare(strict_types=1);

/* app/public/index.php — Panel del Simulador de Equipo Fullstack */

require_once __DIR__ . '/../src/bootstrap.php';

start_app_session();
init_locale();
send_security_headers('page');

$user = current_user();
if ($user === null) {
    header('Location: login.php', true, 302);
    exit;
}

$csrf = csrf_token();
$isTeacher = ($user['sprint_role'] === 'teacher');
$isSuperadmin = ((int) ($user['is_superadmin'] ?? 0)) === 1;
$canAdmin = $isSuperadmin && empty($user['mfa_setup_required']);
$resetConfig = app_config()['reset'] ?? [];
$resetEnabled = $isTeacher && is_array($resetConfig) && ($resetConfig['enabled'] ?? false) === true;
$adminToday = new DateTimeImmutable('today');
$roleKey = 'role.' . $user['sprint_role'];
$roleLabel = t($roleKey);
if ($roleLabel === $roleKey) {
    $roleLabel = (string) $user['sprint_role'];
}
?>
<!DOCTYPE html>
<html lang="<?php echo e(locale_bcp47()); ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="<?php echo e($csrf); ?>">
    <meta name="description" content="<?php echo te('meta.panel_desc'); ?>">
    <title><?php echo te('meta.panel_title', ['view' => t('nav.resumen'), 'app' => t('app.name')]); ?></title>
    <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
    <link rel="stylesheet" href="assets/css/app.css">
    <script src="assets/js/i18n.js" defer></script>
    <script src="assets/js/api.js" defer></script>
    <script src="assets/js/training-cases.js" defer></script>
    <script src="assets/js/app.js" defer></script>
</head>
<body class="app-body">
    <a class="skip-link" href="#contenido"><?php echo te('dash.skip'); ?></a>

    <header class="app-header">
        <div class="app-header-inner">
            <a class="brand" href="../../" aria-label="SF · <?php echo te('dash.brand_aria', ['app' => t('app.name')]); ?>">
                <span class="brand-mark" aria-hidden="true">SF</span>
                <span class="brand-name"><?php echo te('app.name'); ?></span>
            </a>
            <div class="session-bar">
                <span class="session-user" aria-label="<?php echo te('dash.session_aria'); ?>">
                    <span class="session-name"><?php echo e($user['name']); ?></span>
                    <span class="badge" id="userRoleBadge"><?php echo e($roleLabel); ?></span>
                </span>
                <?php echo language_switcher(null, [], 'lang-switch lang-switch-panel'); ?>
                <button type="button" class="btn btn-small btn-guide" id="guideButton" aria-haspopup="dialog" aria-controls="guideCard" title="<?php echo te('guide.button_aria'); ?>"><?php echo te('guide.button'); ?></button>
                <button type="button" class="btn btn-small btn-reactivate" id="guideReactivate" hidden aria-label="<?php echo te('guide.reactivate_aria'); ?>" title="<?php echo te('guide.reactivate_aria'); ?>"><?php echo te('guide.reactivate_short'); ?></button>
                <button type="button" class="btn btn-small btn-accent" id="trainingButton" aria-haspopup="dialog" aria-controls="trainingCard" aria-label="<?php echo te('training.button_aria'); ?>" title="<?php echo te('training.button_aria'); ?>"><?php echo te('training.button'); ?></button>
                <?php if ($resetEnabled): ?>
                <button type="button" class="btn btn-small btn-danger-outline" id="resetDatabaseButton" aria-haspopup="dialog" aria-controls="resetDialog" title="<?php echo te('reset.button_title'); ?>"><?php echo te('reset.button'); ?></button>
                <?php endif; ?>
                <button type="button" class="btn btn-small btn-ghost" id="logoutButton"><?php echo te('dash.logout'); ?></button>
            </div>
        </div>
    </header>

    <nav class="app-nav" aria-label="<?php echo te('dash.nav_aria'); ?>">
        <ul class="nav-list">
            <li><a class="nav-link" href="#resumen" data-view="resumen" aria-current="page"><?php echo te('nav.resumen'); ?></a></li>
            <li><a class="nav-link" href="#tablero" data-view="tablero"><?php echo te('nav.tablero'); ?></a></li>
            <li><a class="nav-link" href="#standup" data-view="standup"><?php echo te('nav.standup'); ?></a></li>
            <li><a class="nav-link" href="#commits" data-view="commits"><?php echo te('nav.commits'); ?></a></li>
            <li><a class="nav-link" href="#chat" data-view="chat"><?php echo te('nav.chat'); ?></a></li>
            <li><a class="nav-link" href="#equipo" data-view="equipo"><?php echo te('nav.equipo'); ?></a></li>
            <li><a class="nav-link" href="#llamada" data-view="llamada"><?php echo te('nav.llamada'); ?></a></li>
            <li><a class="nav-link" href="#cierre" data-view="cierre"><?php echo te('nav.cierre'); ?></a></li>
            <?php if ($canAdmin): ?>
            <li><a class="nav-link" href="#admin" data-view="admin"><?php echo te('nav.admin'); ?></a></li>
            <?php endif; ?>
        </ul>
    </nav>

    <div class="banner-region">
        <p class="banner banner-status" id="appStatus" role="status" aria-live="polite" hidden></p>
        <p class="banner banner-alert" id="appAlert" role="alert" tabindex="-1" hidden></p>
    </div>

    <main id="contenido" class="app-main" tabindex="-1">
        <h1 class="sr-only"><?php echo te('dash.h1'); ?></h1>

        <noscript>
            <p class="banner banner-alert"><?php echo te('dash.noscript'); ?></p>
        </noscript>

        <!-- ===================== RESUMEN ===================== -->
        <section class="view" id="view-resumen" data-view="resumen" aria-labelledby="title-resumen">
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.resumen.eyebrow'); ?></p>
                    <h2 id="title-resumen" tabindex="-1"><?php echo te('view.resumen.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.resumen.lead'); ?></p>
                </div>
                <button type="button" class="btn btn-ghost btn-small" id="refreshData"><?php echo te('dash.refresh_data'); ?></button>
            </div>
            <div id="resumenContent" class="resumen-content" aria-busy="true">
                <p class="empty"><?php echo te('dash.loading'); ?></p>
            </div>
        </section>

        <!-- ===================== TABLERO ===================== -->
        <section class="view" id="view-tablero" data-view="tablero" aria-labelledby="title-tablero" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.tablero.eyebrow'); ?></p>
                    <h2 id="title-tablero" tabindex="-1"><?php echo te('view.tablero.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.tablero.lead'); ?></p>
                </div>
                <div class="view-actions">
                    <button type="button" class="btn btn-primary btn-small" id="toggleTicketForm" aria-expanded="false" aria-controls="newTicketPanel"><?php echo te('board.new_ticket'); ?></button>
                    <button type="button" class="btn btn-ghost btn-small" id="refreshBoard"><?php echo te('board.refresh'); ?></button>
                </div>
            </div>

            <div class="panel" id="newTicketPanel" hidden>
                <h3><?php echo te('board.create_heading'); ?></h3>
                <form id="ticketForm" class="form-grid">
                    <div class="field field-wide">
                        <label for="ticketTitle"><?php echo te('form.title'); ?></label>
                        <input type="text" id="ticketTitle" name="title" required minlength="3" maxlength="180" autocomplete="off">
                    </div>
                    <div class="field">
                        <label for="ticketPoints"><?php echo te('form.story_points'); ?></label>
                        <input type="number" id="ticketPoints" name="story_points" required min="0.5" max="50" step="0.5" value="1">
                    </div>
                    <div class="field">
                        <label for="ticketStatus"><?php echo te('form.initial_status'); ?></label>
                        <select id="ticketStatus" name="status">
                            <option value="todo"><?php echo te('ticket_status.todo'); ?></option>
                            <option value="backlog"><?php echo te('ticket_status.backlog'); ?></option>
                        </select>
                    </div>
                    <div class="field">
                        <label for="ticketAssignee"><?php echo te('form.assignee'); ?></label>
                        <select id="ticketAssignee" name="assignee_id">
                            <option value=""><?php echo te('form.unassigned'); ?></option>
                        </select>
                    </div>
                    <div class="field field-wide">
                        <label for="ticketCriteria"><?php echo te('form.acceptance_criteria'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                        <textarea id="ticketCriteria" name="acceptance_criteria" rows="3" maxlength="2000"></textarea>
                    </div>
                    <div class="form-actions field-wide">
                        <button type="submit" class="btn btn-primary"><?php echo te('form.create_ticket'); ?></button>
                        <button type="button" class="btn btn-ghost" id="cancelTicketForm"><?php echo te('common.cancel'); ?></button>
                    </div>
                </form>
            </div>

            <div id="kanbanBoard" class="kanban-board" aria-busy="true">
                <p class="empty"><?php echo te('board.loading'); ?></p>
            </div>
        </section>

        <!-- ===================== STANDUP ===================== -->
        <section class="view" id="view-standup" data-view="standup" aria-labelledby="title-standup" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.standup.eyebrow'); ?></p>
                    <h2 id="title-standup" tabindex="-1"><?php echo te('view.standup.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.standup.lead'); ?></p>
                </div>
            </div>

            <form id="standupForm" class="panel form-grid">
                <p class="field-wide form-hint"><?php echo te('standup.date'); ?> <strong id="standupDate">—</strong></p>
                <div class="field field-wide">
                    <label for="yesterdayText"><?php echo te('standup.yesterday'); ?></label>
                    <textarea id="yesterdayText" name="yesterday_text" rows="3" required maxlength="2000"></textarea>
                </div>
                <div class="field field-wide">
                    <label for="todayText"><?php echo te('standup.today'); ?></label>
                    <textarea id="todayText" name="today_text" rows="3" required maxlength="2000"></textarea>
                </div>
                <div class="field">
                    <label for="blockerText"><?php echo te('standup.blockers'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                    <textarea id="blockerText" name="blocker_text" rows="2" maxlength="2000"></textarea>
                </div>
                <div class="field">
                    <label for="blockedTicket"><?php echo te('standup.blocked_ticket'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                    <select id="blockedTicket" name="blocked_ticket_id">
                        <option value=""><?php echo te('common.none'); ?></option>
                    </select>
                </div>
                <div class="form-actions field-wide">
                    <button type="submit" class="btn btn-primary"><?php echo te('standup.submit'); ?></button>
                </div>
            </form>

            <section class="sub-section" aria-labelledby="standupListTitle">
                <h3 id="standupListTitle"><?php echo te('standup.list_title'); ?></h3>
                <div id="standupList" class="stack">
                    <p class="empty"><?php echo te('standup.loading'); ?></p>
                </div>
            </section>
        </section>

        <!-- ===================== COMMITS Y PRS ===================== -->
        <section class="view" id="view-commits" data-view="commits" aria-labelledby="title-commits" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.commits.eyebrow'); ?></p>
                    <h2 id="title-commits" tabindex="-1"><?php echo te('view.commits.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.commits.lead'); ?></p>
                </div>
            </div>

            <div class="columns-2">
                <section class="panel" aria-labelledby="commitFormTitle">
                    <h3 id="commitFormTitle"><?php echo te('commits.form_title'); ?></h3>
                    <form id="commitForm" class="form-grid">
                        <div class="field field-wide">
                            <label for="commitBranch"><?php echo te('commits.branch'); ?></label>
                            <input type="text" id="commitBranch" name="branch_name" required maxlength="120" autocomplete="off" placeholder="feat/T-204-descripcion" aria-describedby="commitBranchHint">
                            <p class="field-hint" id="commitBranchHint"><?php echo te('commits.branch_hint_before'); ?> <code>feat|fix|docs|refactor|test/T-204-descripcion</code>.</p>
                        </div>
                        <div class="field field-wide">
                            <label for="commitTicket"><?php echo te('commits.related_ticket'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                            <select id="commitTicket" name="ticket_id">
                                <option value=""><?php echo te('common.none'); ?></option>
                            </select>
                        </div>
                        <div class="field field-wide">
                            <label for="commitMessage"><?php echo te('commits.message'); ?></label>
                            <input type="text" id="commitMessage" name="message" required minlength="3" maxlength="255" autocomplete="off">
                        </div>
                        <div class="form-actions field-wide">
                            <button type="submit" class="btn btn-primary"><?php echo te('commits.save_local'); ?></button>
                        </div>
                    </form>
                </section>

                <section class="panel" aria-labelledby="prFormTitle">
                    <h3 id="prFormTitle"><?php echo te('commits.pr_title'); ?></h3>
                    <form id="prForm" class="form-grid">
                        <div class="field field-wide">
                            <label for="prTicket"><?php echo te('commits.pr_ticket'); ?></label>
                            <select id="prTicket" name="ticket_id" required>
                                <option value=""><?php echo te('commits.select_ticket'); ?></option>
                            </select>
                        </div>
                        <div class="field">
                            <label for="prSource"><?php echo te('commits.source'); ?></label>
                            <input type="text" id="prSource" name="source_branch" required maxlength="120" autocomplete="off" placeholder="feat/T-204-descripcion">
                        </div>
                        <div class="field">
                            <label for="prTarget"><?php echo te('commits.target'); ?></label>
                            <input type="text" id="prTarget" name="target_branch" required maxlength="100" value="main" autocomplete="off">
                        </div>
                        <div class="field field-wide">
                            <label for="prSummary"><?php echo te('commits.summary'); ?></label>
                            <textarea id="prSummary" name="summary" rows="3" required minlength="3" maxlength="2000"></textarea>
                        </div>
                        <div class="field field-wide">
                            <label for="prTestNotes"><?php echo te('commits.test_notes'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                            <textarea id="prTestNotes" name="test_notes" rows="2" maxlength="2000"></textarea>
                        </div>
                        <div class="form-actions field-wide">
                            <button type="submit" class="btn btn-primary"><?php echo te('commits.open_pr'); ?></button>
                        </div>
                    </form>
                </section>
            </div>

            <section class="sub-section" aria-labelledby="commitListTitle">
                <h3 id="commitListTitle"><?php echo te('commits.list_title'); ?></h3>
                <div id="commitList" class="stack">
                    <p class="empty"><?php echo te('commits.loading'); ?></p>
                </div>
            </section>

            <section class="sub-section" aria-labelledby="prListTitle">
                <h3 id="prListTitle"><?php echo te('commits.pr_list_title'); ?></h3>
                <div id="prList" class="stack">
                    <p class="empty"><?php echo te('commits.pr_loading'); ?></p>
                </div>
            </section>
        </section>

        <!-- ===================== CHAT ===================== -->
        <section class="view" id="view-chat" data-view="chat" aria-labelledby="title-chat" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.chat.eyebrow'); ?></p>
                    <h2 id="title-chat" tabindex="-1"><?php echo te('view.chat.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.chat.lead'); ?></p>
                </div>
            </div>

            <div class="panel">
                <div class="chat-toolbar">
                    <div class="field">
                        <label for="chatChannel"><?php echo te('chat.channel'); ?>: <strong id="chatChannelName"><?php echo te('channel.general'); ?></strong></label>
                        <select id="chatChannel">
                            <option value="general"><?php echo te('channel.general'); ?></option>
                            <option value="frontend"><?php echo te('channel.frontend'); ?></option>
                            <option value="backend"><?php echo te('channel.backend'); ?></option>
                            <option value="qa"><?php echo te('channel.qa'); ?></option>
                            <option value="random"><?php echo te('channel.random'); ?></option>
                        </select>
                    </div>
                    <button type="button" class="btn btn-ghost btn-small" id="refreshChat"><?php echo te('chat.refresh'); ?></button>
                </div>

                <ol id="chatMessages" class="chat-messages" aria-label="<?php echo te('chat.messages_aria'); ?>">
                    <li class="empty"><?php echo te('chat.loading'); ?></li>
                </ol>

                <form id="chatForm" class="chat-form">
                    <div class="field">
                        <label for="chatBody"><?php echo te('chat.new_message_in', ['channel' => t('channel.general')]); ?></label>
                        <textarea id="chatBody" name="body" rows="2" required maxlength="1000"></textarea>
                    </div>
                    <button type="submit" class="btn btn-primary"><?php echo te('chat.send'); ?></button>
                </form>
            </div>
        </section>

        <!-- ===================== EQUIPO Y MODO ===================== -->
        <section class="view" id="view-equipo" data-view="equipo" aria-labelledby="title-equipo" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.equipo.eyebrow'); ?></p>
                    <h2 id="title-equipo" tabindex="-1"><?php echo te('view.equipo.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.equipo.lead'); ?></p>
                </div>
            </div>

            <section class="panel" aria-labelledby="ownModeTitle">
                <h3 id="ownModeTitle"><?php echo te('equipo.own_title'); ?></h3>
                <p id="modeDescription" class="form-hint"></p>
                <div id="modeControls" class="mode-controls" role="group" aria-label="<?php echo te('equipo.controls_aria'); ?>"></div>
                <p id="modeLockNote" class="lock-note" hidden></p>
            </section>

            <section class="panel" id="mfaPanel" aria-labelledby="mfaTitle">
                <h3 id="mfaTitle"><?php echo te('mfa.title'); ?></h3>
                <p class="form-hint"><?php echo te('mfa.help'); ?></p>
                <p id="mfaState" class="form-hint" role="status"></p>
                <p id="mfaMessage" class="form-hint" role="status"></p>

                <div id="mfaStartArea">
                    <button type="button" class="btn btn-primary btn-small" id="mfaStartButton"><?php echo te('mfa.start'); ?></button>
                </div>

                <div id="mfaSetupArea" hidden>
                    <p class="form-hint"><?php echo te('mfa.setup_help'); ?></p>
                    <dl class="kv mfa-kv">
                        <dt><?php echo te('mfa.secret_label'); ?></dt>
                        <dd><code id="mfaSecret" class="mfa-code"></code></dd>
                        <dt><?php echo te('mfa.uri_label'); ?></dt>
                        <dd><code id="mfaUri" class="mfa-uri"></code></dd>
                    </dl>
                    <form id="mfaConfirmForm" class="form-grid">
                        <div class="field field-wide">
                            <label for="mfaConfirmCode"><?php echo te('mfa.code_label'); ?></label>
                            <input type="text" id="mfaConfirmCode" name="code" required maxlength="10" inputmode="numeric" autocomplete="one-time-code" spellcheck="false">
                        </div>
                        <div class="form-actions field-wide">
                            <button type="submit" class="btn btn-primary btn-small"><?php echo te('mfa.confirm_button'); ?></button>
                            <button type="button" class="btn btn-ghost btn-small" id="mfaSetupCancel"><?php echo te('common.cancel'); ?></button>
                        </div>
                    </form>
                </div>

                <div id="mfaRecoveryArea" hidden>
                    <p class="form-hint"><?php echo te('mfa.recovery_codes_help'); ?></p>
                    <ul id="mfaRecoveryCodes" class="recovery-codes"></ul>
                    <button type="button" class="btn btn-ghost btn-small" id="mfaRecoveryDismiss"><?php echo te('mfa.recovery_codes_done'); ?></button>
                </div>

                <div id="mfaDisableArea" hidden>
                    <form id="mfaDisableForm" class="form-grid">
                        <p class="form-hint field-wide"><?php echo te('mfa.disable_help'); ?></p>
                        <div class="field">
                            <label for="mfaDisablePassword"><?php echo te('login.password'); ?></label>
                            <input type="password" id="mfaDisablePassword" name="password" required maxlength="200" autocomplete="current-password">
                        </div>
                        <div class="field">
                            <label for="mfaDisableCode"><?php echo te('mfa.code_label'); ?></label>
                            <input type="text" id="mfaDisableCode" name="code" required maxlength="40" autocomplete="one-time-code" spellcheck="false">
                        </div>
                        <div class="form-actions field-wide">
                            <button type="submit" class="btn btn-danger-outline btn-small"><?php echo te('mfa.disable_button'); ?></button>
                        </div>
                    </form>
                    <p class="form-hint" id="mfaSuperadminNote" hidden><?php echo te('mfa.superadmin_required_note'); ?></p>
                </div>
            </section>

            <section class="sub-section" aria-labelledby="teamTitle">
                <h3 id="teamTitle"><?php echo te('equipo.team_title'); ?></h3>
                <div id="teamList" class="stack">
                    <p class="empty"><?php echo te('equipo.loading'); ?></p>
                </div>
            </section>
        </section>

        <!-- ===================== VIDEOLLAMADA WEBRTC ===================== -->
        <section class="view" id="view-llamada" data-view="llamada" aria-labelledby="title-llamada" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.llamada.eyebrow'); ?></p>
                    <h2 id="title-llamada" tabindex="-1"><?php echo te('view.llamada.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.llamada.lead'); ?></p>
                </div>
            </div>

            <div class="panel webrtc-panel">
                <p class="form-hint"><?php echo te('call.help'); ?></p>
                <?php if (!is_https()): ?>
                <p class="alert alert-error" role="note"><?php echo te('call.insecure_note'); ?></p>
                <?php endif; ?>
                <div class="call-actions">
                    <button type="button" class="btn btn-primary" id="callJoinButton"><?php echo te('call.join'); ?></button>
                    <button type="button" class="btn btn-danger-outline" id="callLeaveButton" hidden><?php echo te('call.leave'); ?></button>
                    <button type="button" class="btn btn-ghost btn-small" id="callMicButton" aria-pressed="true" hidden><?php echo te('call.mic_on'); ?></button>
                    <button type="button" class="btn btn-ghost btn-small" id="callCamButton" aria-pressed="true" hidden><?php echo te('call.cam_on'); ?></button>
                </div>
                <p id="callStatus" class="call-status" role="status" aria-live="polite"></p>
                <p id="callError" class="alert call-error" role="alert" tabindex="-1" hidden></p>

                <div class="call-layout">
                    <div class="call-local-wrap">
                        <h3><?php echo te('call.local_title'); ?></h3>
                        <video id="callLocalVideo" class="call-video call-local" autoplay playsinline muted aria-label="<?php echo te('call.local_aria'); ?>"></video>
                        <p id="callLocalPlaceholder" class="call-placeholder"><?php echo te('call.local_placeholder'); ?></p>
                    </div>
                    <div class="call-remote-wrap">
                        <h3><?php echo te('call.remote_title'); ?></h3>
                        <div id="callRemoteVideos" class="call-remote-grid"></div>
                        <p id="callNoPeers" class="empty"><?php echo te('call.no_peers'); ?></p>
                    </div>
                </div>

                <section class="sub-section" aria-labelledby="callPeersTitle">
                    <h3 id="callPeersTitle"><?php echo te('call.peers_title'); ?></h3>
                    <ul id="callPeers" class="call-peers"></ul>
                </section>
            </div>
        </section>

        <!-- ===================== CIERRE ===================== -->
        <section class="view" id="view-cierre" data-view="cierre" aria-labelledby="title-cierre" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.cierre.eyebrow'); ?></p>
                    <h2 id="title-cierre" tabindex="-1"><?php echo te('view.cierre.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.cierre.lead'); ?></p>
                </div>
            </div>

            <div class="panel">
                <h3><?php echo te('cierre.checklist'); ?></h3>
                <ul id="closeChecklist" class="checklist"></ul>
                <p id="closeHint" class="field-hint"></p>
                <div class="form-actions">
                    <button type="button" class="btn btn-primary" id="closeDayButton"><?php echo te('cierre.close'); ?></button>
                </div>
            </div>
        </section>

        <?php if ($canAdmin): ?>
        <!-- ===================== ADMINISTRACION (SUPERADMIN) ===================== -->
        <section class="view" id="view-admin" data-view="admin" aria-labelledby="title-admin" hidden>
            <div class="view-head">
                <div>
                    <p class="eyebrow mono"><?php echo te('view.admin.eyebrow'); ?></p>
                    <h2 id="title-admin" tabindex="-1"><?php echo te('view.admin.title'); ?></h2>
                    <p class="view-lead"><?php echo te('view.admin.lead'); ?></p>
                </div>
            </div>

            <div id="adminResetResult" class="panel admin-reset-result" hidden>
                <h3><?php echo te('admin.reset_link_title'); ?></h3>
                <p class="form-hint"><?php echo te('admin.reset_link_help'); ?></p>
                <p><code id="adminResetLink" class="mfa-uri"></code></p>
                <p class="form-hint" id="adminResetMeta"></p>
            </div>

            <div class="columns-2 admin-columns">
                <div class="admin-col">
                    <section class="panel" aria-labelledby="adminCreateUserTitle">
                        <h3 id="adminCreateUserTitle"><?php echo te('admin.new_user_title'); ?></h3>
                        <p class="form-hint"><?php echo te('admin.users_help'); ?></p>
                        <form id="adminCreateUserForm" class="form-grid" novalidate>
                            <div class="field">
                                <label for="adminCreateName"><?php echo te('admin.name'); ?></label>
                                <input type="text" id="adminCreateName" name="name" required minlength="2" maxlength="100" autocomplete="off">
                            </div>
                            <div class="field">
                                <label for="adminCreateEmail"><?php echo te('admin.email'); ?></label>
                                <input type="email" id="adminCreateEmail" name="email" required maxlength="160" autocomplete="off" inputmode="email" spellcheck="false">
                            </div>
                            <div class="field">
                                <label for="adminCreatePassword"><?php echo te('admin.password'); ?></label>
                                <input type="password" id="adminCreatePassword" name="password" required minlength="10" maxlength="200" autocomplete="new-password">
                            </div>
                            <div class="field">
                                <label for="adminCreatePasswordConfirm"><?php echo te('admin.password_confirm'); ?></label>
                                <input type="password" id="adminCreatePasswordConfirm" name="password_confirm" required minlength="10" maxlength="200" autocomplete="new-password">
                            </div>
                            <div class="field">
                                <label for="adminCreateRole"><?php echo te('admin.role'); ?></label>
                                <select id="adminCreateRole" name="sprint_role">
                                    <option value="teacher"><?php echo te('role.teacher'); ?></option>
                                    <option value="product_owner"><?php echo te('role.product_owner'); ?></option>
                                    <option value="tech_lead"><?php echo te('role.tech_lead'); ?></option>
                                    <option value="frontend" selected><?php echo te('role.frontend'); ?></option>
                                    <option value="backend"><?php echo te('role.backend'); ?></option>
                                    <option value="qa"><?php echo te('role.qa'); ?></option>
                                </select>
                            </div>
                            <div class="field">
                                <label for="adminCreateMode"><?php echo te('admin.mode'); ?></label>
                                <select id="adminCreateMode" name="learning_mode">
                                    <option value="guided" selected><?php echo te('mode.guided_short'); ?></option>
                                    <option value="free"><?php echo te('mode.free_short'); ?></option>
                                </select>
                            </div>
                            <div class="field checkbox-field field-wide">
                                <input type="checkbox" id="adminCreateSuperadmin" name="is_superadmin">
                                <label for="adminCreateSuperadmin"><?php echo te('admin.is_superadmin'); ?></label>
                            </div>
                            <div class="form-actions field-wide">
                                <button type="submit" class="btn btn-primary btn-small" id="adminCreateUserSubmit"><?php echo te('admin.create_user'); ?></button>
                            </div>
                        </form>
                    </section>

                    <section class="panel" aria-labelledby="adminCreateSprintTitle">
                        <h3 id="adminCreateSprintTitle"><?php echo te('admin.new_sprint_title'); ?></h3>
                        <p class="form-hint"><?php echo te('admin.sprints_help'); ?></p>
                        <form id="adminCreateSprintForm" class="form-grid" novalidate>
                            <div class="field field-wide">
                                <label for="adminSprintName"><?php echo te('admin.sprint_name'); ?></label>
                                <input type="text" id="adminSprintName" name="sprint_name" required minlength="2" maxlength="100" autocomplete="off">
                            </div>
                            <div class="field field-wide">
                                <label for="adminSprintGoal"><?php echo te('admin.sprint_goal'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                                <input type="text" id="adminSprintGoal" name="sprint_goal" maxlength="2000" autocomplete="off">
                            </div>
                            <div class="field">
                                <label for="adminSprintStart"><?php echo te('admin.starts_on'); ?></label>
                                <input type="date" id="adminSprintStart" name="starts_on" required value="<?php echo e($adminToday->format('Y-m-d')); ?>">
                            </div>
                            <div class="field">
                                <label for="adminSprintEnd"><?php echo te('admin.ends_on'); ?></label>
                                <input type="date" id="adminSprintEnd" name="ends_on" required value="<?php echo e($adminToday->modify('+14 days')->format('Y-m-d')); ?>">
                            </div>
                            <div class="field field-wide">
                                <label for="adminSprintStatus"><?php echo te('admin.sprint_status'); ?></label>
                                <select id="adminSprintStatus" name="sprint_status">
                                    <option value="planned" selected><?php echo te('sprint_status.planned'); ?></option>
                                    <option value="active"><?php echo te('sprint_status.active'); ?></option>
                                    <option value="closed"><?php echo te('sprint_status.closed'); ?></option>
                                </select>
                            </div>
                            <div class="form-actions field-wide">
                                <button type="submit" class="btn btn-primary btn-small" id="adminCreateSprintSubmit"><?php echo te('admin.create_sprint'); ?></button>
                            </div>
                        </form>
                    </section>
                </div>

                <div class="admin-col">
                    <section class="sub-section" aria-labelledby="adminUsersTitle">
                        <h3 id="adminUsersTitle"><?php echo te('admin.list_title'); ?></h3>
                        <div id="adminUsers" class="stack">
                            <p class="empty"><?php echo te('dash.loading'); ?></p>
                        </div>
                    </section>

                    <section class="sub-section" aria-labelledby="adminSprintsTitle">
                        <h3 id="adminSprintsTitle"><?php echo te('admin.sprint_list_title'); ?></h3>
                        <div id="adminSprints" class="stack">
                            <p class="empty"><?php echo te('dash.loading'); ?></p>
                        </div>
                    </section>

                    <section class="sub-section" aria-labelledby="adminRequestsTitle">
                        <h3 id="adminRequestsTitle"><?php echo te('admin.requests_title'); ?></h3>
                        <p class="form-hint"><?php echo te('admin.requests_help'); ?></p>
                        <div id="adminRequests" class="stack">
                            <p class="empty"><?php echo te('dash.loading'); ?></p>
                        </div>
                    </section>
                </div>
            </div>

            <section class="sub-section" aria-labelledby="adminBackupsTitle">
                <h3 id="adminBackupsTitle"><?php echo te('admin.backups_title'); ?></h3>
                <p class="form-hint" id="adminBackupsHelp"><?php echo te('admin.backups_help'); ?></p>
                <p class="form-hint" id="adminMailStatus"></p>
                <div id="adminBackups" class="stack">
                    <p class="empty"><?php echo te('dash.loading'); ?></p>
                </div>
            </section>
        </section>
        <?php endif; ?>
    </main>

    <aside class="guide" id="guideCard" role="dialog" aria-modal="false" aria-labelledby="guideTitle" aria-describedby="guideBody" hidden>
        <div class="guide-live" aria-live="polite" aria-atomic="true">
            <div class="guide-top">
                <span class="guide-role badge" id="guideRole"></span>
                <span class="guide-progress mono" id="guideProgress"></span>
            </div>
            <h2 class="guide-title" id="guideTitle" tabindex="-1"></h2>
            <p class="guide-body" id="guideBody"></p>
            <div class="guide-analogy">
                <span class="guide-analogy-label mono" aria-hidden="true"><?php echo te('guide.analogy_label'); ?></span>
                <p class="guide-analogy-text" id="guideAnalogy"></p>
            </div>
            <p class="guide-auto-note" id="guideAutoNote" hidden><?php echo te('guide.auto_off'); ?></p>
        </div>
        <div class="guide-actions">
            <button type="button" class="btn btn-ghost btn-small" id="guideBack"><?php echo te('guide.back'); ?></button>
            <button type="button" class="btn btn-primary btn-small" id="guideNext"><?php echo te('guide.next'); ?></button>
        </div>
        <div class="guide-footer">
            <button type="button" class="guide-pref" id="guidePref"><?php echo te('guide.dismiss'); ?></button>
        </div>
        <button type="button" class="guide-close" id="guideClose" aria-label="<?php echo te('guide.close'); ?>"><span aria-hidden="true">×</span></button>
    </aside>

    <aside class="guide training-offer" id="trainingOffer" role="dialog" aria-modal="false" aria-labelledby="trainingOfferTitle" aria-describedby="trainingOfferBody" hidden>
        <h2 class="guide-title" id="trainingOfferTitle" tabindex="-1"><?php echo te('training.offer_title'); ?></h2>
        <p class="guide-body" id="trainingOfferBody"></p>
        <div class="guide-actions">
            <button type="button" class="btn btn-primary btn-small" id="trainingOfferStart"><?php echo te('training.offer_start'); ?></button>
            <button type="button" class="btn btn-ghost btn-small" id="trainingOfferDismiss"><?php echo te('training.offer_dismiss'); ?></button>
        </div>
        <button type="button" class="guide-close" id="trainingOfferClose" aria-label="<?php echo te('training.offer_dismiss'); ?>"><span aria-hidden="true">×</span></button>
    </aside>

    <aside class="guide training-card" id="trainingCard" role="dialog" aria-modal="false" aria-labelledby="trainingTitle" aria-describedby="trainingInstruction" hidden>
        <div class="guide-top">
            <span class="badge" id="trainingBadge"><?php echo te('training.badge'); ?></span>
            <span class="badge badge-soft" id="trainingState"></span>
            <span class="badge badge-soft" id="trainingExampleBadge" hidden><?php echo te('training.example_badge'); ?></span>
            <span class="guide-progress mono" id="trainingProgress"></span>
        </div>
        <h2 class="guide-title" id="trainingTitle" tabindex="-1"></h2>
        <p class="training-instruction" id="trainingInstruction"></p>
        <div class="training-data">
            <h3 class="training-data-title" id="trainingDataTitle"><?php echo te('training.data_label'); ?></h3>
            <dl class="kv training-kv" id="trainingData" aria-labelledby="trainingDataTitle"></dl>
        </div>
        <p class="training-feedback" id="trainingFeedback" role="status" aria-live="polite" aria-atomic="true"></p>
        <p class="training-error" id="trainingError" role="alert" aria-atomic="true"></p>
        <div class="guide-actions">
            <button type="button" class="btn btn-ghost btn-small" id="trainingSkip"><?php echo te('training.skip'); ?></button>
            <button type="button" class="btn btn-primary btn-small" id="trainingNext" hidden><?php echo te('training.next'); ?></button>
        </div>
        <div class="guide-footer training-footer">
            <span class="mono training-count" id="trainingSolvedCount"></span>
            <button type="button" class="guide-pref" id="trainingRestart"><?php echo te('training.restart'); ?></button>
        </div>
        <button type="button" class="guide-close" id="trainingClose" aria-label="<?php echo te('training.close'); ?>"><span aria-hidden="true">×</span></button>
    </aside>

    <?php if ($resetEnabled): ?>
    <div class="modal-backdrop" id="resetDialog" hidden>
        <section class="modal-panel" id="resetDialogPanel" role="dialog" aria-modal="true" aria-labelledby="resetDialogTitle" aria-describedby="resetDialogBody">
            <button type="button" class="modal-close" id="resetDialogClose" aria-label="<?php echo te('reset.close_aria'); ?>"><span aria-hidden="true">×</span></button>
            <h2 class="modal-title" id="resetDialogTitle" tabindex="-1"><?php echo te('reset.dialog_title'); ?></h2>
            <p class="modal-body" id="resetDialogBody"><?php echo te('reset.dialog_body'); ?></p>
            <ul class="reset-points">
                <li><?php echo te('reset.point_backup'); ?></li>
                <li><?php echo te('reset.point_destroy'); ?></li>
                <li><?php echo te('reset.point_restore'); ?></li>
                <li><?php echo te('reset.point_session'); ?></li>
            </ul>
            <p class="reset-error" id="resetError" role="alert" tabindex="-1" hidden></p>
            <form id="resetForm" class="reset-form">
                <label class="reset-check" for="resetConfirmCheck">
                    <input type="checkbox" id="resetConfirmCheck" name="confirm" value="1">
                    <span><?php echo te('reset.confirm_label'); ?></span>
                </label>
                <div class="form-actions modal-actions">
                    <button type="button" class="btn btn-ghost" id="resetCancel"><?php echo te('reset.cancel'); ?></button>
                    <button type="submit" class="btn btn-danger" id="resetConfirmButton" disabled><?php echo te('reset.confirm_button'); ?></button>
                </div>
            </form>
        </section>
    </div>
    <?php endif; ?>

    <footer class="app-footer">
        <p><?php echo te('app.name'); ?> · <span id="footerUser"><?php echo e($user['name']); ?></span> · <?php echo te('dash.footer_suffix'); ?></p>
    </footer>
</body>
</html>
