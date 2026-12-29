    /* ===== src/99-exports.js — module return: inject/apply/__test surface + loader close ===== */
    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply,
      __test: {
        BoardFence, BoardCard, SidebarBoard, SIDEBAR_TAB_ID, SIDEBAR_TAB_KIND, insertBoardTagFor, insertSelectionQuoteFor, insertSelectionQuoteViaActions, planSelectionQuote, selectionQuoteFor, saveSnapshotPayload,
        shortHash, parseSpec, parseGrid, parseCell, parseClues, SpecError,
        createEditorState, applyEditorAction, editorToModel, makeSnapshot,
        normalizeSelectedCells, persistentSelectionState,
        normalizeEditorState, tagRefFor, selectionCellsForTag, tagRefWithCells, neighborFor, renderBoardSvg,
        draftKey, draftUiKey, buildDraftPayload, parseDraftPayload, encodeDraftHistory, decodeDraftHistory, pruneDraftStorage, loadDraft, saveDraft, saveDraftUi, clearDraft, clearDraftMain,
        renderMetaRow, renderEditorToolbar, renderPinnedBoard, renderPinnedMini, scrollViewportFor, isLatestBoardCard, PURPOSE_KEYS, computeState, DEFAULT_TOOL, STANDARD_COLORS,
        LIGHT_THEME, DARK_THEME, SOFT, SOFT_DARK, fillForTheme, strongForTheme, luminanceOf,
        normalizeEditorLinks, cloneLinks, normalizeCandColors, cloneCandColors, countCandColors, countCandColorName, addEditorLink, linkRelation, pruneEditorAnnotations, withCandColor, annotationsSignature, rangeCells, paintSelectionAdd, isPalmTouch, gesturePointerDecision, gestureTapSlop, gestureReleaseIsTap, gestureTouchDragIntent, TAP_SLOP_TOUCH, TAP_SLOP_PEN, TAP_SLOP_MOUSE, TAP_MAX_DRIFT_TOUCH, TAP_SCROLL_DOMINANCE, PALM_CONTACT_MIN_PX, CAND_COLOR_INKS, CAND_COLOR_CN, biLocalKeysForModel,
        normalizeLinkEndpoint, isGroupLinkEndpoint, linkEndpointCells, linkEndpointCandidates, linkEndpointLabel, linkEndpointId, linkEndpointAlive, linkSameEndpoint,
        normalizeEditorAls, cloneAls, compactCells, alsOccurrenceCells, alsEliminationPairs, alsRoleColor, ALS_GROUP_IDS, ALS_LAYER_KEYS, alsAllLayers, normalizeAlsLayers, alsAnyLayerVisible, alsMarksVisible, renderAlsLegend,
        normalizeAssumptions, normalizeAssumptionBase, activeAssumptionTrial, assumptionContradiction, assumptionReplay, applyAssumptionAction, assumptionViewFor, assumptionNote, assumptionUnits,
        TOOL_KEY_MAP, toolNumericCommand, autoSinglePlan, autoSingleMessage,
        alsBuildGroupInfo, buildAlsXyWing, inferAlsXyWing, alsBuildCommand, contradictionCellsForModel,
        autoCandidatesEditor,
        autoSingleSummary, autoSingleMergedLabel,
        themeStoreInfo, ensureGlobalStyles, subscribeDarkTheme, registerDraftFlush, flushAllDrafts,
        historyEffectiveStack, historyCanUndo, historyUndoTarget, historyBlocks, historyFutureCount, historySummary, HISTORY_RECENT_BLOCKS,
        strongRelationGraph, strongTwoColorPlan, resolveTwoColorLayers, migrateLegacyTwoNets, TWO_COLOR_PRESETS, TWO_COLOR_INFO, TWO_PRESET_ALIASES, twoColorInfo, normalizeTwoNets, cloneTwoNets, twoPresetById, normalizeTwoPair, normalizeTwoHidden, twoPairClickState, visibleTwoNetsFor, DEFAULT_TWO_COLORS, biLocalWhitePlan, syncBiLocalWhites,
      },
    }
  },
})
