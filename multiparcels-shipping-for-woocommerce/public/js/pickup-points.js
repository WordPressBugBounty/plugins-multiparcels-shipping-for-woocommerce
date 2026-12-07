var a = {
    \u0440: "a",
    \u010D: "c",
    \u0119: "e",
    \u0117: "e",
    \u012F: "i",
    \u0161: "s",
    \u0173: "u",
    \u016B: "u",
    \u017E: "z"
};
function transliterate(word) {
    return word.split('').map(function (char) {
        return a[char] || char;
    }).join("");
}
// Blocks: keep the pickup selector synchronized with the current rate and country.
let mpBlocksScope = null;
let mpBlocksVersion = 0;
let mpBlocksRequest = null;
let mpBlocksMarkup = '';
let mpBlocksMarkupLoading = false;
let mpBlocksScheduled = false;
let mpBlocksRenderedSelect = null;
let mpBlocksRenderedScope = null;

function mpGetBlocksCart() {
    return window.wp && wp.data && wp.data.select('wc/store/cart');
}

function mpBlocksSelectedRate() {
    const $ = jQuery;
    const $package = $('.wc-block-components-shipping-rates-control__package').first();
    const checked = $package.find('input[type=radio]:checked').val();
    if (checked) return checked;
    const cart = mpGetBlocksCart();
    const packages = cart && cart.getShippingRates ? cart.getShippingRates() : [];
    const rates = packages && packages[0] && packages[0].shipping_rates;
    const selected = Array.isArray(rates) ? rates.find(function (rate) { return rate.selected; }) : null;
    // A local pickup rate may be selected in a separate Checkout block.
    if (selected && ($package.length || selected.method_id === 'local_pickup' || selected.method_id === 'pickup_location')) {
        return selected.rate_id || '';
    }
    return '';
}

function mpBlocksCountry() {
    const cart = mpGetBlocksCart();
    const customer = cart && cart.getCustomerData ? cart.getCustomerData() : null;
    return jQuery('#shipping-country').val() ||
        (customer && customer.shippingAddress && customer.shippingAddress.country) ||
        (customer && customer.billingAddress && customer.billingAddress.country) || '';
}

function mpClearPickupSelection(blocks) {
    const suffix = blocks ? '_block' : '';
    localStorage.removeItem('mp_selected_pickup_point' + suffix);
    localStorage.removeItem('mp_selected_pickup_point_text' + suffix);
    localStorage.removeItem('mp_selected_pickup_scope' + suffix);
    window.multiparcels_selected_location = '';
    window.multiparcels_selected_location_text = '';
    sendPickupAjax('');
}

function mpResetBlocksSelect() {
    const $ = jQuery;
    mpBlocksVersion++;
    if (mpBlocksRequest) {
        mpBlocksRequest.abort();
        mpBlocksRequest = null;
    }
    const $select = $('#mp-wc-pickup-point-shipping-select-block');
    if (mpBlocksRenderedSelect && mpBlocksRenderedSelect !== $select[0]) {
        const $old = $(mpBlocksRenderedSelect);
        $old.off('change.mpBlocksPickup');
        if ($old.data('select2')) $old.select2('destroy');
    }
    $select.off('change.mpBlocksPickup');
    if ($select.data('select2')) {
        $select.select2('destroy');
    }
    $select.empty().append(new Option('', '', true, true));
    $('#mp-wc-pickup-point-shipping-block').hide();
    mpBlocksRenderedSelect = null;
    mpBlocksRenderedScope = null;
}

function initCheckoutWatcher() {
    if (!jQuery('.wc-block-checkout, .wp-block-woocommerce-checkout-fields-block').length || mpBlocksScheduled) return;
    mpBlocksScheduled = true;
    window.requestAnimationFrame(function () {
        mpBlocksScheduled = false;
        initializeCheckoutBlocks();
    });
}

function initializeCheckoutBlocks() {
    const $ = jQuery;
    const selectedValue = mpBlocksSelectedRate();
    if (!selectedValue) {
        // React can briefly remove the shipping rates during a cart update.
        $('#mp-wc-pickup-point-shipping-block').hide();
        if (mpBlocksRenderedSelect) mpResetBlocksSelect();
        return;
    }
    handleShippingMethodChange(selectedValue);
}

function handleShippingMethodChange(selectedValue) {
    const $ = jQuery;
    const scope = selectedValue + '|' + mpBlocksCountry();
    if (scope !== mpBlocksScope) {
        const previousScope = mpBlocksScope;
        mpBlocksScope = scope;
        mpResetBlocksSelect();
        if (previousScope !== null || localStorage.getItem('mp_selected_pickup_scope_block') !== scope) {
            mpClearPickupSelection(true);
        }
    }

    if (selectedValue.indexOf('multiparcels') !== 0 ||
        (!isPickupPoint(selectedValue) && selectedValue.indexOf('siuntos_autobusais') === -1)) {
        return;
    }

    const $package = $('.wc-block-components-shipping-rates-control__package').first();
    if (!$package.length) return;
    let $select = $('#mp-wc-pickup-point-shipping-select-block');
    if (!$select.length) {
        if (!$package.length || mpBlocksMarkupLoading) return;
        if (!mpBlocksMarkup) {
            mpBlocksMarkupLoading = true;
            $.post(multiparcels.ajax_url, { action: 'load_additional_block', nonce: multiparcels.nonce })
                .done(function (response) {
                    if (String(response).indexOf('mp-wc-pickup-point-shipping-block') !== -1) {
                        mpBlocksMarkup = response;
                    }
                }).always(function () {
                    mpBlocksMarkupLoading = false;
                    if (mpBlocksMarkup) initCheckoutWatcher();
                });
            return;
        }
        $package.append(mpBlocksMarkup);
        $select = $('#mp-wc-pickup-point-shipping-select-block');
    }
    if (!$select.length || (mpBlocksRenderedSelect === $select[0] && mpBlocksRenderedScope === scope)) return;

    mpResetBlocksSelect();
    mpBlocksRenderedSelect = $select[0];
    mpBlocksRenderedScope = scope;
    const version = mpBlocksVersion;
    const show = function (isStorage) {
        if (!mpBlocksRequestIsCurrent(version) || $select[0] !== $('#mp-wc-pickup-point-shipping-select-block')[0]) return;
        if (isStorage) {
            mpClearPickupSelection(true);
            return;
        }
        if (isPickupPoint(selectedValue)) {
            setupPickupPointSelect(selectedValue);
        } else {
            setupSiuntosAutobusaisSelect(selectedValue);
        }
    };
    if (selectedValue.indexOf('lp_express') > 0) {
        multiparcelsIsStorageShippingMethod(selectedValue, show);
    } else {
        show(false);
    }
}
function isPickupPoint(value) {
    return (
        value.includes('terminal') ||
        value.includes('pickup_point') ||
        value.includes('post_lv_post')
    );
}
function multiparcelsIsStorageShippingMethod(selectedValue, callback) {
    if (!selectedValue) {
        callback(false);
        return;
    }
    if (Array.isArray(multiparcels.storage_shipping_method_rate_ids) &&
        multiparcels.storage_shipping_method_rate_ids.indexOf(selectedValue) !== -1) {
        callback(true);
        return;
    }
    jQuery.ajax({
        url: multiparcels.ajax_url,
        type: 'POST',
        data: {
            action: 'multiparcels_is_storage_shipping_method',
            selected_value: selectedValue,
            nonce: multiparcels.nonce
        }
    }).done(function (response) {
        callback(parseInt(response, 10) === 1);
    }).fail(function () {
        // Preserve the original fallback when the storage check is unavailable.
        callback(false);
    });
}

function mpPickupResult(option) {
    if (!option.id) return option.text;
    if (option.first_line) {
        return jQuery('<span>').text(option.first_line + ' ').append(
            jQuery('<small>').text(option.second_line || '')
        );
    }
    return jQuery('<span>').text(option.text);
}

function mpRestoreBlocksPickup($select) {
    if (localStorage.getItem('mp_selected_pickup_scope_block') !== mpBlocksScope) return;
    const id = localStorage.getItem('mp_selected_pickup_point_block');
    const text = localStorage.getItem('mp_selected_pickup_point_text_block');
    if (id && id !== 'null' && text && text !== 'null') {
        $select.append(new Option(text, id, true, true)).trigger('change.select2');
        sendPickupAjax(id);
    }
}

function mpBlocksRequestIsCurrent(version) {
    return version === mpBlocksVersion && mpBlocksScope === mpBlocksSelectedRate() + '|' + mpBlocksCountry();
}

function mpBindBlocksPickup($select, version) {
    $select.off('change.mpBlocksPickup').on('change.mpBlocksPickup', function () {
        if (!mpBlocksRequestIsCurrent(version)) return;
        const item = $select.select2('data')[0];
        if (!item || !item.id) {
            mpClearPickupSelection(true);
            return;
        }
        localStorage.setItem('mp_selected_pickup_scope_block', mpBlocksScope);
        localStorage.setItem('mp_selected_pickup_point_block', item.id);
        localStorage.setItem('mp_selected_pickup_point_text_block', item.text);
        sendPickupAjax(item.id);
    });
}
function setupPickupPointSelect(selectedValue) {
    const $ = jQuery;
    const $select = $('#mp-wc-pickup-point-shipping-select-block');
    const version = mpBlocksVersion;
    $('#mp-wc-pickup-point-shipping-block').show();
    $select.show().empty().append(new Option('', '', true, true));
    $select.select2({
        placeholder: multiparcels.text.please_select_pickup_point_location,
        width: '100%',
        ajax: {
            url: multiparcels.ajax_url,
            type: 'POST',
            dataType: 'json',
            delay: 0,
            transport: function (params, success, failure) {
                if (!mpBlocksRequestIsCurrent(version)) return;
                if (mpBlocksRequest) mpBlocksRequest.abort();
                mpBlocksRequest = $.ajax(params);
                mpBlocksRequest.done(function (data) {
                    if (mpBlocksRequestIsCurrent(version)) success(data);
                }).fail(function (jqXHR, textStatus) {
                    if (mpBlocksRequestIsCurrent(version) && textStatus !== 'abort') failure();
                });
                return mpBlocksRequest;
            },
            data: function (params) {
                return {
                    action: 'multiparcels_checkout_get_pickup_points_blocks',
                    nonce: multiparcels.nonce,
                    selected_value: selectedValue,
                    country: mpBlocksCountry(),
                    q: params.term || '',
                    page: params.page || 1,
                };
            },
            processResults: function (data, params) {
                params.page = params.page || 1;
                // return {
                //     results: data.results,
                //     pagination: data.pagination
                // };
                let results = Array.isArray(data.results) ? data.results.map(function(cityGroup) {
                    return {
                        text: cityGroup.text || '',
                        children: Array.isArray(cityGroup.children) ? cityGroup.children.map(function(item) {
                            return {
                                id: item.id || '',
                                text: item.text || '',
                                first_line: item.first_line || '',
                                second_line: item.second_line || ''
                            };
                        }) : []
                    };
                }) : [];
                return {
                    results: results,
                    pagination: { more: data.pagination?.more || false }
                };
            }
        },
        language: {
            searching: function() {
                return multiparcels.text.searching || 'Searching...';
            },
            noResults: function() {
                return multiparcels.text.pickup_location_not_found || 'No pickup locations found';
            },
            loadingMore: function() {
                return multiparcels.text.loading_more || 'Loading more results...';
            }
        }
    });
    mpRestoreBlocksPickup($select);
    mpBindBlocksPickup($select, version);
}
function setupSiuntosAutobusaisSelect(selectedValue) {
    const $ = jQuery;
    const $select = $('#mp-wc-pickup-point-shipping-select-block');
    const version = mpBlocksVersion;
    $('#mp-wc-pickup-point-shipping-block').show();
    $select.show().empty().append(new Option('', '', true, true));
    $select.select2({
        placeholder: multiparcels.text.please_select_pickup_point_location,
        width: '100%',
        ajax: {
            url: multiparcels.ajax_url,
            type: 'POST',
            dataType: 'json',
            delay: 0,
            transport: function (params, success, failure) {
                if (!mpBlocksRequestIsCurrent(version)) return;
                if (mpBlocksRequest) mpBlocksRequest.abort();
                mpBlocksRequest = $.ajax(params);
                mpBlocksRequest.done(function (data) {
                    if (mpBlocksRequestIsCurrent(version)) success(data);
                }).fail(function (jqXHR, textStatus) {
                    if (mpBlocksRequestIsCurrent(version) && textStatus !== 'abort') failure();
                });
                return mpBlocksRequest;
            },
            data: function (params) {
                return {
                    action: 'multiparcels_checkout_get_pickup_points_siuntos_autobusais_blocks',
                    nonce: multiparcels.nonce,
                    selected_value: selectedValue,
                    country: mpBlocksCountry(),
                    q: params.term || '',
                    page: params.page || 1
                };
            },
            processResults: function (data, params) {
                params.page = params.page || 1;
                return {
                    results: data.results,
                    pagination: data.pagination
                };
            }
        }
    });
    mpRestoreBlocksPickup($select);
    mpBindBlocksPickup($select, version);
}
let mpPickupWrite = null;
let mpPickupPending;
function sendPickupAjax(pickupId) {
    mpPickupPending = pickupId || '';
    if (mpPickupWrite) return;
    const value = mpPickupPending;
    mpPickupPending = undefined;
    mpPickupWrite = jQuery.post(multiparcels.ajax_url, {
        action: 'multiparcels_store_pickup_selection',
        nonce: multiparcels.nonce,
        multiparcels_pickup_location_value: value
    });
    mpPickupWrite.always(function () {
        mpPickupWrite = null;
        if (mpPickupPending !== undefined) sendPickupAjax(mpPickupPending);
    });
}
function multiparcelsHidePickupPointSelects() {
    jQuery('#mp-wc-pickup-point-shipping-block').hide();
    jQuery('#mp-wc-pickup-point-shipping-select-block').hide();
    jQuery('#mp-wc-pickup-point-shipping').hide();
    jQuery('#mp-wc-pickup-point-shipping-select').val('').trigger('change');
    jQuery('#mp-selected-pickup-point-info-wrapper').hide();
    jQuery('#mp-map-preview').hide();
    jQuery('.mp-selected-pickup-point-info').html('');
    jQuery('.multiparcels-pickup-point-wrapper').hide();
    jQuery('.multiparcels-terminal-wrapper').hide();
    jQuery('.multiparcels-pickup-point-select').hide();
    jQuery('.multiparcels-terminal-select').hide();
    jQuery('select[name="multiparcels_location_identifier"]').val('').trigger('change');
    jQuery('input[name="multiparcels_location_identifier"]').val('');
    localStorage.removeItem('mp_selected_pickup_point');
    localStorage.removeItem('mp_selected_pickup_point_text');
    localStorage.removeItem('mp_selected_pickup_point_block');
    localStorage.removeItem('mp_selected_pickup_point_text_block');
    localStorage.removeItem('mp_selected_pickup_scope');
    localStorage.removeItem('mp_selected_pickup_scope_block');
    window.multiparcels_selected_location = '';
    window.multiparcels_selected_location_text = '';
}
let mpClassicScope = null;
let mpClassicVersion = 0;
let mpClassicRequest = null;
let mpClassicSearchRequest = null;

function mpClassicShippingMethods() {
    const $ = jQuery;
    const methods = {};
    $('select.shipping_method, input[name^="shipping_method"][type="radio"]:checked, input[name^="shipping_method"][type="hidden"]').each(function () {
        methods[$(this).data('index')] = $(this).val();
    });
    if ($.isEmptyObject(methods)) {
        $('input.shipping_method:checked').each(function () {
            methods[$(this).data('index')] = $(this).val();
        });
    }
    return methods;
}

function mpClassicCountry() {
    const $ = jQuery;
    return ($('#ship-to-different-address-checkbox').is(':checked')
        ? $('#shipping_country').val() : $('#billing_country').val()) || '';
}

function mpClassicCurrentScope() {
    const methods = mpClassicShippingMethods();
    const keys = Object.keys(methods);
    return (keys.length ? jQuery.trim(methods[keys[0]]) : '') + '|' + mpClassicCountry();
}

function mpCancelClassicRequests() {
    mpClassicVersion++;
    if (mpClassicRequest) {
        mpClassicRequest.abort();
        mpClassicRequest = null;
    }
    if (mpClassicSearchRequest) {
        mpClassicSearchRequest.abort();
        mpClassicSearchRequest = null;
    }
}

function mpClearClassicControl() {
    const $ = jQuery;
    const $select = $('#mp-wc-pickup-point-shipping-select');
    if ($select.data('select2') && typeof $.fn.selectWoo === 'function') {
        $select.selectWoo('destroy');
    }
    $select.empty().append(new Option(multiparcels.text.please_select_pickup_point_location, '', true, true)).prop('disabled', true);
    $('#mp-wc-pickup-point-shipping').hide();
    $('#mp-selected-pickup-point-info-wrapper, #mp-map-preview').hide();
    $('.mp-selected-pickup-point-info').empty();
    window.multiparcels_select_points_by_identifier = {};
}

function mpSyncClassicScope() {
    const scope = mpClassicCurrentScope();
    if (scope === mpClassicScope) return;
    const previousScope = mpClassicScope;
    mpClassicScope = scope;
    mpCancelClassicRequests();
    mpClearClassicControl();
    if (previousScope !== null || localStorage.getItem('mp_selected_pickup_scope') !== scope) {
        mpClearPickupSelection(false);
    }
}

jQuery(document).ready(function() {
    const $ = jQuery;
    if ($('.wc-block-checkout, .wp-block-woocommerce-checkout-fields-block').length) {
        $(document).on('change.mpBlocksPickup click.mpBlocksPickup',
            '.wc-block-components-shipping-rates-control__package input[type=radio], .wc-block-checkout__shipping-method-option',
            function () {
                initializeCheckoutBlocks();
                initCheckoutWatcher();
            });
        // WooCommerce also changes shipping rates without a radio click.
        if (mpGetBlocksCart() && wp.data.subscribe) {
            wp.data.subscribe(initCheckoutWatcher, 'wc/store/cart');
        }
        new MutationObserver(initCheckoutWatcher).observe(document.body, { childList: true, subtree: true });
        initCheckoutWatcher();
    }
    // $('#shipping-country').on('change', function() {
    $(document).on('change', '#shipping-country', function() {
        // Do not replace the React shipping rates when WooCommerce can update them itself.
        if (mpGetBlocksCart()) {
            if (mpBlocksSelectedRate()) {
                initializeCheckoutBlocks();
            } else if (mpBlocksScope !== null) {
                mpResetBlocksSelect();
                mpClearPickupSelection(true);
                mpBlocksScope = null;
            }
            initCheckoutWatcher();
            return;
        }
        mpResetBlocksSelect();
        mpClearPickupSelection(true);
        mpBlocksScope = null;
        // Legacy fallback for older Blocks without the cart data store.
        // Read current checkout shipping fields
        const country = $('#shipping-country').val() || '';
        const state   = $('#shipping-state').val() || 'Vilnius';
        const postcode = $('#shipping-postcode').val() || '';
        const city    = $('#shipping-city').val() || '';
        // Only send if at least country is selected
        if (!country) return;
        const shippingAddress = {
            country: country,
            state: state,
            postcode: postcode,
            city: city
        };
        $.ajax({
            // url: '/wp-json/wc/store/v1/batch',
            url: '/index.php?rest_route=/wc/store/v1/batch',
            method: 'POST',
            contentType: 'application/json',
            // headers: {
            //     'X-WP-Nonce': 'dee34b149e' // your nonce here
            // },
            data: JSON.stringify({
                requests: [
                    {
                        body: {
                            billing_address: {
                                first_name: "",
                                last_name: "",
                                company: "",
                                address_1: "",
                                address_2: "",
                                city: "",
                                state: "",
                                postcode: "",
                                country: country,
                                email: "",
                                phone: ""
                            },
                            shipping_address: {
                                first_name: "",
                                last_name: "",
                                company: "",
                                address_1: "",
                                address_2: "",
                                city: "",
                                state: "",
                                postcode: "",
                                country: country,
                                phone: ""
                            }
                        },
                        cache: 'no-store',
                        data: {
                            billing_address: {
                                first_name: "",
                                last_name: "",
                                company: "",
                                address_1: "",
                                address_2: "",
                                city: "",
                                state: "",
                                postcode: "",
                                country: country,
                                email: "",
                                phone: ""
                            },
                            shipping_address: {
                                first_name: "",
                                last_name: "",
                                company: "",
                                address_1: "",
                                address_2: "",
                                city: "",
                                state: "",
                                postcode: "",
                                country: country,
                                phone: ""
                            }
                        },
                        headers: {
                            'Nonce': multiparcels.nonce // your nonce here
                        },
                        method: "POST",
                        path: "/wc/store/v1/cart/update-customer",
                    }
                ]
            }),
            success: function(response) {
                if ($('#shipping-country').val() !== country) return;
                const shippingRates = response.responses[0].body.shipping_rates[0].shipping_rates;
                $('.wc-block-components-shipping-rates-control__package .wc-block-components-radio-control').html("");
                $('#mp-wc-pickup-point-shipping-block').hide();
                var html = '';
                shippingRates.forEach((method, index) => {
                    let price = method.price/100;
                    if (index === 0) {
                        html += '<label class="wc-block-components-radio-control__option wc-block-components-radio-control__option-checked wc-block-components-radio-control__option--checked-option-highlighted" for="radio-control-0-' + method.rate_id +'">';
                        html += '<input id="radio-control-0-'+ method.rate_id +'" class="wc-block-components-radio-control__input" type="radio" name="radio-control-0" aria-describedby="radio-control-0-'+ method.rate_id +'__secondary-label" aria-disabled="false" value="' + method.rate_id +'" checked="">';
                    } else {
                        html += '<label class="wc-block-components-radio-control__option" for="radio-control-0-' + method.rate_id +'">';
                        html += '<input id="radio-control-0-'+ method.rate_id +'" class="wc-block-components-radio-control__input" type="radio" name="radio-control-0" aria-describedby="radio-control-0-' + method.rate_id +'__secondary-label" aria-disabled="false" value="'+ method.rate_id + '">';
                    }
                    html += '<div class="wc-block-components-radio-control__option-layout">';
                    html += '<div class="wc-block-components-radio-control__label-group"><span id="radio-control-0-' + method.rate_id +'__label" class="wc-block-components-radio-control__label">' + method.name +'</span><span id="radio-control-0-'+ method.rate_id +'__secondary-label" class="wc-block-components-radio-control__secondary-label"><span class="wc-block-formatted-money-amount wc-block-components-formatted-money-amount">'+ price +' €</span></span></div>';
                    html += '</div>';
                    html += '</label>';
                });
                $('.wc-block-components-shipping-rates-control__package .wc-block-components-radio-control').append(html);
                // rebind click to new inputs
                // $('.wc-block-components-shipping-rates-control__package .wc-block-components-radio-control__input').off('click').on('click', function() {
                //     timedCount();
                // });
                //
                // find the checked input
                const firstChecked = $('.wc-block-components-shipping-rates-control__package .wc-block-components-radio-control__input:checked');
                // run your logic manually
                if (firstChecked.length) {
                    //firstChecked.trigger('click'); // or trigger('change')
                    initCheckoutWatcher();
                }
                // timedCount();
            },
            error: function(xhr, status, error) {
                console.error('Error updating customer via batch:', error, xhr.responseText);
            }
        });
    });
    $(document).on('input change', '#shipping-city, #shipping-state, #shipping-postcode', initCheckoutWatcher);
    if (!document.querySelector('.wc-block-checkout, .wp-block-woocommerce-checkout-fields-block')) {
        // Clear immediately, but fetch points only after WooCommerce has updated its session.
        $(document).on('input change', '#billing_country, #shipping_country, #ship-to-different-address-checkbox, .shipping_method, input[name^="shipping_method"]', mpSyncClassicScope);
    }
});
function initializeClassicPickupPointsSelect(storageResult) {
    const $ = jQuery;
    if ($('.wc-block-checkout, .wp-block-woocommerce-checkout-fields-block').length) return;
    mpSyncClassicScope();
    mpCancelClassicRequests();
    const requestVersion = mpClassicVersion;
    const scope = mpClassicScope;
    const isCurrent = function () {
        return requestVersion === mpClassicVersion && scope === mpClassicCurrentScope();
    };
    $('#mp-wc-pickup-point-shipping').hide();
    let placeholder_classic = multiparcels.text.please_select_pickup_point_location;
    var shipping_methods = mpClassicShippingMethods();
    var show_title = false;
    if (multiparcels.display_pickup_location_title == 'yes') {
        show_title = true;
    }
    var rey_theme = $('body').hasClass('theme-rey') && $('.rey-checkout-shipping').length && $('.rey-checkout-shipping').is(":visible");
    if (!show_title) {
        $("#mp-wc-pickup-point-shipping .mp-please-select-location").hide();
    }
    $("#preferred_delivery_time_field").hide();
    $('.multiparcels-door-code').addClass('multiparcels-door-code-invisible').removeClass('multiparcels-door-code-visible');
    if (rey_theme && $('.multiparcels-rey-theme-modified-step').length) {
        var originalText = $('.multiparcels-rey-theme-modified-step').attr('data-original-text');
        $(".multiparcels-rey-theme-modified-step")
            .removeClass('multiparcels-rey-theme-modified-step')
            .attr('href', '#')
            .text(originalText)
            .addClass('__step-fwd');
    }
    if (Object.keys(shipping_methods).length > 0) {
        var shipping_methods_keys = Object.keys(shipping_methods);
        var shipping_method = $.trim(shipping_methods[shipping_methods_keys[0]]);
        $('#mp-wc-pickup-point-shipping').addClass('multiparcels-loading');
        var terminal_shipping_fields = $("");
        if (multiparcels.hide_not_required_terminal_fields === 'yes') {
            terminal_shipping_fields = $("#billing_address_1_field, #billing_address_2_field, #billing_city_field, #billing_postcode_field, #shipping_address_1_field, #shipping_address_2_field, #shipping_city_field, #shipping_postcode_field");
            terminal_shipping_fields.show();
        }
        var local_pickup_shipping_fields = $("");
        if (multiparcels.hide_not_required_local_pickup_fields === 'yes') {
            local_pickup_shipping_fields = $("#billing_address_1_field, #billing_address_2_field, #billing_city_field, #billing_postcode_field, #shipping_address_1_field, #shipping_address_2_field, #shipping_city_field, #shipping_postcode_field");
            local_pickup_shipping_fields.show();
        }
        // is MultiParcels and pickup location
        if (
            (shipping_method.indexOf("_siuntos_autobusais_courier") !== -1) ||
            (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("_bus_station") !== -1) ||
            (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("_pickup_point") !== -1) ||
            (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("_terminal") !== -1) ||
            (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("post_lv_pickup_point") !== -1 && shipping_method.split(':')[0].endsWith('_post')) ||
            (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("multiparcels_post_lv_post") !== -1 && shipping_method.split(':')[0].endsWith('_post'))) {
            if (shipping_method.indexOf('lp_express') > 0) {
                if (typeof storageResult !== 'boolean') {
                    multiparcelsIsStorageShippingMethod(shipping_method, function (isStorage) {
                        if (isCurrent()) initializeClassicPickupPointsSelect(isStorage);
                    });
                    return;
                }
                if (storageResult) {
                    multiparcelsHidePickupPointSelects();
                    sendPickupAjax('');
                    return;
                }
            }
            // Reset selected
            $("#mp-selected-pickup-point-info-wrapper").hide();
            $("#mp-map-preview").hide();
            mpClearClassicControl();
            var latvian_post = false;
            if (shipping_method.indexOf("post_lv") !== -1) {
                latvian_post = true;
            }
            if (!latvian_post) {
                terminal_shipping_fields.hide();
            }
            if (rey_theme && $('.rey-checkoutPage-form .__step[data-step="shipping"]').is(':visible')) {
                var step = $('.rey-checkoutPage-form .__step[data-step="shipping"]')
                    .find('.__step-footer .btn-primary');
                var originalText = step.text();
                step.attr('data-original-text', originalText);
                $('.rey-checkoutPage-form .__step[data-step="shipping"]')
                    .find('.__step-footer .btn-primary')
                    .removeClass('__step-fwd')
                    .addClass('multiparcels-rey-theme-modified-step')
                    .attr('href', 'javascript:;')
                    .text(multiparcels.text.please_select_pickup_point_location);
            }
            $('#mp-wc-pickup-point-shipping').show();
            mpClassicRequest = $.ajax({
                type: 'POST',
                url: multiparcels.ajax_url,
                data: {
                    'action': 'multiparcels_checkout_get_pickup_points',
                    'nonce': multiparcels.nonce
                },
                dataType: 'json',
                success: function (points) {
                    if (!isCurrent() || !points || !Array.isArray(points.all)) return;
                    // Index by the actual option value, including encoded Post LV values.
                    const byIdentifier = Object.assign({}, points.by_identifier || {});
                    points.all.forEach(function (item) {
                        const children = Array.isArray(item.children) ? item.children : [item];
                        children.forEach(function (point) {
                            if (point.id) byIdentifier[point.id] = point;
                        });
                    });
                    window.multiparcels_select_points_by_identifier = byIdentifier;
                    $('#mp-wc-pickup-point-shipping').removeClass('multiparcels-loading');
                    const $select = $('#mp-wc-pickup-point-shipping-select');
                    $select.empty().append(new Option('', '', true, true)).prop('disabled', false);
                    if (typeof jQuery.fn.selectWoo === "function") {
                        $select.selectWoo({
                            placeholder: multiparcels.placeholder_text || 'Please select pickup point',
                            allowClear: true,
                            width: '100%',
                            minimumInputLength: 0,
                            ajax: {
                                url: multiparcels.ajax_url,
                                type: 'POST',
                                dataType: 'json',
                                delay: 0,
                                transport: function(params, success, failure) {
                                    if (!isCurrent()) return;
                                    if (mpClassicSearchRequest) mpClassicSearchRequest.abort();
                                    mpClassicSearchRequest = $.ajax(params);
                                    mpClassicSearchRequest.done(function (data) {
                                        if (isCurrent()) success(data);
                                    }).fail(function (jqXHR, textStatus) {
                                        if (isCurrent() && textStatus !== 'abort') failure();
                                    });
                                    return mpClassicSearchRequest;
                                },
                                data: function(params) {
                                    return {
                                        action: 'multiparcels_checkout_get_pickup_points_classic',
                                        nonce: multiparcels.nonce,
                                        q: params.term || '',
                                        page: params.page || 1
                                    };
                                },
                                processResults: function(data, params) {
                                    params.page = params.page || 1;
                                    if (!isCurrent()) return { results: [], pagination: { more: false } };
                                    let results = Array.isArray(data.results) ? data.results.map(function(cityGroup) {
                                        return {
                                            text: cityGroup.text || '',
                                            children: Array.isArray(cityGroup.children) ? cityGroup.children.map(function(item) {
                                                if (item.id && item.location) {
                                                    window.multiparcels_select_points_by_identifier[item.id] = item;
                                                }
                                                return {
                                                    id: item.id || '',
                                                    text: item.text || '',
                                                    first_line: item.first_line || '',
                                                    second_line: item.second_line || ''
                                                };
                                            }) : []
                                        };
                                    }) : [];
                                    return {
                                        results: results,
                                        pagination: { more: data.pagination?.more || false }
                                    };
                                },
                                cache: true
                            },
                            language: {
                                searching: function() {
                                    return multiparcels.text.searching || 'Searching...';
                                },
                                noResults: function() {
                                    return multiparcels.text.pickup_location_not_found || 'No pickup locations found';
                                },
                                loadingMore: function() {
                                    return multiparcels.text.loading_more || 'Loading more results...';
                                }
                            },
                            templateResult: mpPickupResult,
                            templateSelection: function(data) {
                                if (!data.id) { // placeholder or empty
                                    return multiparcels.placeholder_text || 'Please select pickup point';
                                }
                                return data.second_line ? data.first_line + ' (' + data.second_line + ')' : data.first_line || data.text;
                            }
                        });
                    } else {
                        $select.empty().append(new Option(multiparcels.text.please_select_pickup_point_location, '', true, true));
                        points.all.forEach(function (item) {
                            if (Array.isArray(item.children)) {
                                const group = $('<optgroup>').attr('label', item.text);
                                item.children.forEach(function (point) {
                                    if (point.id) group.append(new Option(point.text, point.id));
                                });
                                $select.append(group);
                            } else if (item.id) {
                                $select.append(new Option(item.text, item.id));
                            }
                        });
                    }
                    const savedPickup = localStorage.getItem('mp_selected_pickup_point');
                    if (localStorage.getItem('mp_selected_pickup_scope') === scope &&
                        savedPickup && byIdentifier[savedPickup] && String(byIdentifier[savedPickup].id) === savedPickup) {
                        if (typeof jQuery.fn.selectWoo === 'function') {
                            $select.append(new Option(byIdentifier[savedPickup].text, savedPickup, true, true));
                        }
                        $select.val(savedPickup).trigger('change');
                    } else if (savedPickup && savedPickup !== 'null') {
                        mpClearPickupSelection(false);
                    }
                }
            });
        } else if (shipping_method.substr(0, 12) === 'multiparcels') {
            mpClearClassicControl();
            if (shipping_method.indexOf("venipak") !== -1) {
                var cities = multiparcels.preferred_delivery_time_cities;
                var city = transliterate($("#billing_city").val().toLowerCase());
                var is_big_city = cities.indexOf(city) != -1;
                if (is_big_city) {
                    $.ajax({
                        type: 'POST',
                        url: multiparcels.ajax_url,
                        data: {
                            'action': 'multiparcels_is_preferred_delivery_time_available',
                            'nonce': multiparcels.nonce
                        },
                        dataType: 'json',
                        success: function (response) {
                            if (!isCurrent()) return;
                            if (response.success == true) {
                                var options = '';
                                response.times.forEach(function (value, key) {
                                    options += "<option value='" + key + "'>" + value + "</option>";
                                });
                                $("#preferred_delivery_time_field select").html(options);
                                $("#preferred_delivery_time_field").show();
                                if (typeof jQuery.fn.selectWoo === "function") {
                                    $("#preferred_delivery_time").selectWoo();
                                }
                                if (typeof window.multiparcels_selected_delivery_time != 'undefined' && window.multiparcels_selected_delivery_time) {
                                    $('#preferred_delivery_time').val(window.multiparcels_selected_delivery_time).trigger('change');
                                }
                            }
                        }
                    });
                }
                $.ajax({
                    type: 'POST',
                    url: multiparcels.ajax_url,
                    data: {
                        'action': 'multiparcels_venipak_door_code',
                        'nonce': multiparcels.nonce
                    },
                    dataType: 'json',
                    success: function (response) {
                        if (!isCurrent()) return;
                        if (response.success) {
                            $('.multiparcels-door-code').addClass('multiparcels-door-code-visible').removeClass('multiparcels-door-code-invisible');
                        }
                    }
                });
                // Reset any previous selection
                $('#mp-wc-pickup-point-shipping-select').val('');
            }
        } else if(shipping_method.split(':')[0] == 'local_pickup') {
            local_pickup_shipping_fields.hide();
            // Reset any previous selection
            $('#mp-wc-pickup-point-shipping-select').val('');
        } else {
            // Reset any previous selection
            $('#mp-wc-pickup-point-shipping-select').val('');
        }
    }
}
jQuery(document).on('updated_checkout cfw_updated_checkout', function (e, data) {
    initializeClassicPickupPointsSelect();
});
// jQuery(document).on('updated_checkout cfw_updated_checkout', function (e, data) {
//     const $ = jQuery;
//
//     $('#mp-wc-pickup-point-shipping').hide();
//
//     let placeholder_classic = multiparcels.text.please_select_pickup_point_location;
//
//     var shipping_methods = {};
//
//     $('select.shipping_method, input[name^="shipping_method"][type="radio"]:checked, input[name^="shipping_method"][type="hidden"]').each(function () {
//
//         shipping_methods[$(this).data('index')] = $(this).val();
//
//     });
//
//
//
//     var show_title = false;
//
//
//
//     if (multiparcels.display_pickup_location_title == 'yes') {
//
//         show_title = true;
//
//     }
//
//
//
//     var rey_theme = $('body').hasClass('theme-rey') && $('.rey-checkout-shipping').length && $('.rey-checkout-shipping').is(":visible");
//
//
//
//     if (!show_title) {
//
//         $("#mp-wc-pickup-point-shipping .mp-please-select-location").hide();
//
//     }
//
//
//
//     $("#preferred_delivery_time_field").hide();
//
//
//
//     $('.multiparcels-door-code').addClass('multiparcels-door-code-invisible').removeClass('multiparcels-door-code-visible');
//
//
//
//     if (rey_theme && $('.multiparcels-rey-theme-modified-step').length) {
//
//         var originalText = $('.multiparcels-rey-theme-modified-step').attr('data-original-text');
//
//
//
//         $(".multiparcels-rey-theme-modified-step")
//
//             .removeClass('multiparcels-rey-theme-modified-step')
//
//             .attr('href', '#')
//
//             .text(originalText)
//
//             .addClass('__step-fwd');
//
//     }
//
//
//
//     if (Object.keys(shipping_methods).length > 0) {
//
//
//
//         var shipping_methods_keys = Object.keys(shipping_methods);
//
//         var shipping_method = $.trim(shipping_methods[shipping_methods_keys[0]]);
//
//         $('#mp-wc-pickup-point-shipping').addClass('multiparcels-loading');
//
//
//
//         var terminal_shipping_fields = $("");
//
//         if (multiparcels.hide_not_required_terminal_fields === 'yes') {
//
//             terminal_shipping_fields = $("#billing_address_1_field, #billing_address_2_field, #billing_city_field, #billing_postcode_field, #shipping_address_1_field, #shipping_address_2_field, #shipping_city_field, #shipping_postcode_field");
//
//             terminal_shipping_fields.show();
//
//         }
//
//
//
//
//
//         var local_pickup_shipping_fields = $("");
//
//         if (multiparcels.hide_not_required_local_pickup_fields === 'yes') {
//
//             local_pickup_shipping_fields = $("#billing_address_1_field, #billing_address_2_field, #billing_city_field, #billing_postcode_field, #shipping_address_1_field, #shipping_address_2_field, #shipping_city_field, #shipping_postcode_field");
//
//             local_pickup_shipping_fields.show();
//
//         }
//
//
//
//
//
//         // is MultiParcels and pickup location
//         console.log(shipping_method);
//
//         if (
//             (shipping_method.indexOf("_siuntos_autobusais_courier") !== -1) ||
//             (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("_bus_station") !== -1) ||
//             (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("_pickup_point") !== -1) ||
//
//             (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("_terminal") !== -1) ||
//
//             (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("post_lv_pickup_point") !== -1 && shipping_method.split(':')[0].endsWith('_post')) ||
//
//             (shipping_method.substr(0, 12) === 'multiparcels' && shipping_method.indexOf("multiparcels_post_lv_post") !== -1 && shipping_method.split(':')[0].endsWith('_post'))) {
//
//
//
//             // Reset selected
//
//             $("#mp-selected-pickup-point-info-wrapper").hide();
//
//             $("#mp-map-preview").hide();
//
//             $("#mp-wc-pickup-point-shipping-select").html('');
//
//             $(".mp-selected-pickup-point-info").html('');
//
//             var latvian_post = false;
//
//
//
//             if (shipping_method.indexOf("post_lv") !== -1) {
//
//                 latvian_post = true;
//
//             }
//
//
//
//             if (!latvian_post) {
//
//                 terminal_shipping_fields.hide();
//
//             }
//
//
//
//             if (rey_theme && $('.rey-checkoutPage-form .__step[data-step="shipping"]').is(':visible')) {
//
//                 var step = $('.rey-checkoutPage-form .__step[data-step="shipping"]')
//
//                     .find('.__step-footer .btn-primary');
//
//                 var originalText = step.text();
//
//                 step.attr('data-original-text', originalText);
//
//
//
//                 $('.rey-checkoutPage-form .__step[data-step="shipping"]')
//
//                     .find('.__step-footer .btn-primary')
//
//                     .removeClass('__step-fwd')
//
//                     .addClass('multiparcels-rey-theme-modified-step')
//
//                     .attr('href', 'javascript:;')
//
//                     .text(multiparcels.text.please_select_pickup_point_location);
//
//             }
//
//
//
//             $('#mp-wc-pickup-point-shipping').show();
//
//             $.ajax({
//
//                 type: 'POST',
//
//                 url: multiparcels.ajax_url,
//
//                 data: {
//
//                     'action': 'multiparcels_checkout_get_pickup_points'
//
//                 },
//
//                 dataType: 'json',
//
//                 success: function (points) {
//
//                     window.multiparcels_select_points_by_identifier = points.by_identifier;
//
//
//
//                     $('#mp-wc-pickup-point-shipping').removeClass('multiparcels-loading');
//
//
//
//                     $('#mp-wc-pickup-point-shipping-select').html("");
//
//                     // Add an empty <option> for placeholder
//                     // $('#mp-wc-pickup-point-shipping-select').html('<option></option>');
//
//
//
//                     if (typeof jQuery.fn.selectWoo === "function") {
//
//                         let currentRequest = null;
//
//                         $('#mp-wc-pickup-point-shipping-select').selectWoo({
//                             placeholder: multiparcels.placeholder_text || 'Please select pickup point',
//                             allowClear: true,
//                             allowClear: true,
//                             width: '100%',
//                             minimumInputLength: 0,
//                             ajax: {
//                                 url: multiparcels.ajax_url,
//                                 type: 'POST',
//                                 dataType: 'json',
//                                 delay: 250,
//                                 transport: function(params, success, failure) {
//                                     // Abort previous request
//                                     if (currentRequest) {
//                                         currentRequest.abort();
//                                     }
//
//                                     // New request
//                                     currentRequest = $.ajax(params);
//
//                                     currentRequest.then(success);
//                                     currentRequest.fail(function(jqXHR, textStatus) {
//                                         // Ignore if request was aborted
//                                         if (textStatus !== 'abort') {
//                                             failure();
//                                         }
//                                     });
//
//                                     return currentRequest;
//                                 },
//                                 data: function(params) {
//                                     return {
//                                         action: 'multiparcels_checkout_get_pickup_points_classic',
//                                         q: params.term || '',
//                                         page: params.page || 1
//                                     };
//                                 },
//                                 processResults: function(data, params) {
//                                     params.page = params.page || 1;
//                                     // return {
//                                     //     results: data.items.map(function(item) {
//                                     //         return {
//                                     //             id: item.id,
//                                     //             text: item.first_line + (item.second_line ? ' (' + item.second_line + ')' : ''),
//                                     //             first_line: item.first_line,
//                                     //             second_line: item.second_line
//                                     //         };
//                                     //     }),
//                                     //     pagination: { more: (params.page * 20) < data.total_count }
//                                     // };
//                                     let results = data.items.map(function(item) {
//                                         return {
//                                             id: item.id,
//                                             text: item.first_line + (item.second_line ? ' (' + item.second_line + ')' : ''),
//                                             first_line: item.first_line,
//                                             second_line: item.second_line
//                                         };
//                                     });
//
//                                     return { results: results, pagination: { more: (params.page * 20) < data.total_count } };
//                                 },
//                                 cache: true
//                             },
//                             language: {
//                                 noResults: function() {
//                                     return multiparcels.text.pickup_location_not_found;
//                                 }
//                             },
//                             templateResult: function(option) {
//                                 if (option.first_line) {
//                                     return $('<span>' + option.first_line + ' <small>' + option.second_line + '</small></span>');
//                                 }
//                                 return $('<span>' + option.text + '</span>');
//                             },
//                             templateSelection: function(data) {
//                                 if (!data.id) { // empty value, show placeholder
//                                     return multiparcels.placeholder_text || 'Please select pickup point';
//                                 }
//                                 // return data.second_line ? data.first_line + ' (' + data.second_line + ')' : data.first_line;
//                                 return data.second_line ? data.first_line + ' (' + data.second_line + ')' : data.first_line;
//                             }
//                         });
//
//                         // select first element by default
//                         // $('#mp-wc-pickup-point-shipping-select').click();
//                         // $('#mp-wc-pickup-point-shipping-select').selectWoo({
//                         //
//                         //     data: points.all,
//                         //
//                         //     placeholderOption: 'first',
//                         //
//                         //     width: '100%',
//                         //
//                         //     language: {
//                         //
//                         //         noResults: function () {
//                         //
//                         //             return multiparcels.text.pickup_location_not_found;
//                         //
//                         //         }
//                         //
//                         //     },
//                         //
//                         //     templateResult: function (option) {
//                         //
//                         //         if (typeof option.first_line == 'string') {
//                         //
//                         //             return $(
//                         //
//                         //                 '<span>' + option.first_line + ' <small>' + option.second_line + '</small></span>'
//                         //
//                         //             );
//                         //
//                         //         }
//                         //
//                         //
//                         //
//                         //         return $('<span>' + option.text + '</span>');
//                         //
//                         //     },
//                         //
//                         //     templateSelection: function (data, container) {
//                         //
//                         //         if (typeof data.second_line != 'undefined' && data.second_line) {
//                         //
//                         //             return data.first_line + ' (' + data.second_line + ')';
//                         //
//                         //         }
//                         //
//                         //
//                         //
//                         //         return data.first_line;
//                         //
//                         //     }
//                         //
//                         // })
//                         //
//                         //     // add search placeholder
//                         //
//                         //     .data('select2')
//                         //
//                         //     .$dropdown
//                         //
//                         //     .find(':input.select2-search__field')
//                         //
//                         //     .attr('placeholder', multiparcels.placeholder_text);
//
//                     } else {
//
//                         var items = '';
//
//
//
//                         $.each(points.all, function (key, value) {
//
//                             if (typeof value.children === 'object') {
//
//                                 items += "<optgroup label='" + value.text + "'>";
//
//                                 $.each(value.children, function (key2, value2) {
//
//                                     items += '<option value=' + value2.id + '>' + value2.text + '</option>';
//
//                                 });
//
//                                 items += "</optgroup>";
//
//                             } else {
//
//                                 items += '<option value=' + value.id + '>' + value.text + '</option>';
//
//                             }
//
//                         });
//
//
//
//                         $('#mp-wc-pickup-point-shipping-select').html(items);
//
//                     }
//
//
//
//                     // if (typeof window.multiparcels_selected_location != 'undefined' && window.multiparcels_selected_location) {
//                     //
//                     //     // check if it actually exists
//                     //
//                     //     if ($('#mp-wc-pickup-point-shipping-select').find("option[value='" + window.multiparcels_selected_location + "']").length) {
//                     //
//                     //         $('#mp-wc-pickup-point-shipping-select').val(window.multiparcels_selected_location).trigger('change');
//                     //
//                     //     }
//                     //
//                     // }
//
//                 }
//
//             });
//
//         } else if (shipping_method.substr(0, 12) === 'multiparcels') {
//
//             if (shipping_method.indexOf("venipak") !== -1) {
//
//                 var cities = multiparcels.preferred_delivery_time_cities;
//
//                 var city = transliterate($("#billing_city").val().toLowerCase());
//
//                 var is_big_city = cities.indexOf(city) != -1;
//
//
//
//                 if (is_big_city) {
//
//                     $.ajax({
//
//                         type: 'POST',
//
//                         url: multiparcels.ajax_url,
//
//                         data: {
//
//                             'action': 'multiparcels_is_preferred_delivery_time_available'
//
//                         },
//
//                         dataType: 'json',
//
//                         success: function (response) {
//
//                             if (response.success == true) {
//
//                                 var options = '';
//
//
//
//                                 response.times.forEach(function (value, key) {
//
//                                     options += "<option value='" + key + "'>" + value + "</option>";
//
//                                 });
//
//
//
//                                 $("#preferred_delivery_time_field select").html(options);
//
//                                 $("#preferred_delivery_time_field").show();
//
//
//
//                                 if (typeof jQuery.fn.selectWoo === "function") {
//
//                                     $("#preferred_delivery_time").selectWoo();
//
//                                 }
//
//
//
//                                 if (typeof window.multiparcels_selected_delivery_time != 'undefined' && window.multiparcels_selected_delivery_time) {
//
//                                     $('#preferred_delivery_time').val(window.multiparcels_selected_delivery_time).trigger('change');
//
//                                 }
//
//                             }
//
//                         }
//
//                     });
//
//                 }
//
//
//
//                 $.ajax({
//
//                     type: 'POST',
//
//                     url: multiparcels.ajax_url,
//
//                     data: {
//
//                         'action': 'multiparcels_venipak_door_code'
//
//                     },
//
//                     dataType: 'json',
//
//                     success: function (response) {
//
//                         if (response.success) {
//
//                             $('.multiparcels-door-code').addClass('multiparcels-door-code-visible').removeClass('multiparcels-door-code-invisible');
//
//                         }
//
//                     }
//
//                 });
//
//
//
//                 // Reset any previous selection
//
//                 $('#mp-wc-pickup-point-shipping-select').val('');
//
//             }
//
//         } else if(shipping_method.split(':')[0] == 'local_pickup') {
//
//             local_pickup_shipping_fields.hide();
//
//
//
//             // Reset any previous selection
//
//             $('#mp-wc-pickup-point-shipping-select').val('');
//
//         } else {
//
//             // Reset any previous selection
//
//             $('#mp-wc-pickup-point-shipping-select').val('');
//
//         }
//
//     }
//
// });
jQuery(document).on('change', '#mp-wc-pickup-point-shipping-select', function () {
    const $ = jQuery;
    var val = $('#mp-wc-pickup-point-shipping-select').val();
    var text = $(this).find(':selected').text();
    // Save only a selection belonging to the currently displayed carrier/country.
    if (mpClassicScope !== mpClassicCurrentScope()) return;
    if (val && window.multiparcels_select_points_by_identifier && window.multiparcels_select_points_by_identifier[val]) {
        localStorage.setItem('mp_selected_pickup_scope', mpClassicScope);
        localStorage.setItem('mp_selected_pickup_point', val);
        localStorage.setItem('mp_selected_pickup_point_text', text);
        // The Divi-specific endpoint writes the same WooCommerce session key.
        sendPickupAjax(val);
    } else {
        val = '';
        $(this).val('').trigger('change.select2');
        mpClearPickupSelection(false);
    }
    $("#mp-selected-pickup-point-info-wrapper").hide();
    $("#mp-map-preview").hide();
    var show_information = false;
    if (multiparcels.display_selected_pickup_location_information == 'yes') {
        show_information = true;
    }
    // remember selected location
    window.multiparcels_selected_location = val;
    if (val == '' || !show_information) {
        $(".mp-selected-pickup-point-info").html('');
    } else {
        var location = window.multiparcels_select_points_by_identifier[val];
        // to prevent selecting location from a different carrier when switching between
        // shipping methods
        if (location) {
            $("#mp-selected-pickup-point-info-wrapper").show();
            var rey_theme = $('body').hasClass('theme-rey') && $('.rey-checkout-shipping').length && $('.rey-checkout-shipping').is(":visible");
            if (rey_theme && $('.multiparcels-rey-theme-modified-step').length) {
                var originalText = $('.multiparcels-rey-theme-modified-step').attr('data-original-text');
                $(".multiparcels-rey-theme-modified-step")
                    .removeClass('multiparcels-rey-theme-modified-step')
                    .attr('href', '#')
                    .text(originalText)
                    .addClass('__step-fwd');
            }
            var html = location['second_line'] + "<br/>";
            if (location.location && location.location.working_hours) {
                html += multiparcels.text.working_hours + ": <strong>" + location.location.working_hours + "</strong><br/>";
            }
            if (location.location && location.location.comment) {
                html += "<small>" + location.location.comment + "</small><br/>";
            }
            $(".mp-selected-pickup-point-info").html(html);
            if (typeof google === "object" && google.maps && location.location && location.location.latitude && location.location.longitude) {
                $("#mp-map-preview").show();
                var position = {
                    lat: parseFloat(location.location.latitude),
                    lng: parseFloat(location.location.longitude)
                };
                var map = new google.maps.Map(document.getElementById('mp-gmap'), {
                    center: position,
                    zoom: 15
                });
                new google.maps.Marker({
                    position: position,
                    map: map
                });
            }
        }
    }
});
/**
 * Remember selected delivery time
 */
jQuery(document).on('change', '#preferred_delivery_time', function () {
    const $ = jQuery;
    window.multiparcels_selected_delivery_time = $(this).val();
});
/**
 * AeroCheckout
 */
jQuery(document).on('change', '.wfacp_shipping_radio input', function () {
    const $ = jQuery;
    mpSyncClassicScope();
    $(document.body).trigger('update_checkout');
});