<template>
	<s-text-field
		v-if="allowEmail"
		v-model="model"
		placeholder="Введите номер телефона или email"
		prepend-inner-icon="phone"
		autocomplete="username"
		@paste="formatPastedPhone"
		@update:focused="formatTypedPhone"
	/>
	<s-mask-input
		v-else
		v-model="model"
		mask="+7 (###) ###-##-##"
		placeholder="Введите номер телефона"
		prepend-inner-icon="phone"
	/>
</template>

<script setup>
	defineProps({ allowEmail: Boolean });
	const model = defineModel();

	function formatPhone(login) {
		if (!/^[\d\s()+-]+$/.test(login)) return;

		const digits = login.replace(/\D/g, "").replace(/^[78](?=\d{10}$)/, "");
		if (digits.length === 10) {
			return digits.replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, "+7 ($1) $2-$3-$4");
		}
	}

	function formatTypedPhone(focused) {
		if (focused) return;

		const phone = formatPhone(model.value ?? "");
		if (phone) model.value = phone;
	}

	function formatPastedPhone(event) {
		const pastedText = event.clipboardData?.getData("text");
		if (!pastedText) return;

		const { value, selectionStart, selectionEnd } = event.target;
		const login = value.slice(0, selectionStart) + pastedText + value.slice(selectionEnd);
		const phone = formatPhone(login);
		if (!phone) return;

		event.preventDefault();
		model.value = phone;
	}
</script>
