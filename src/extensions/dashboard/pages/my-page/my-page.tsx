import React, { type FC, useState, useEffect } from 'react';
import {
  Badge,
  Box,
  Button,
  Card,
  Dropdown,
  EmptyState,
  FormField,
  IconButton,
  Page,
  Text,
  TextButton,
  WixDesignSystemProvider
} from '@wix/design-system';
import '@wix/design-system/styles.global.css';
import { DataConnect, DataDisconnect, Delete } from '@wix/wix-ui-icons-common';
import { httpClient } from '@wix/essentials';
import type { FieldMapping } from '../../../../types';

const WIX_FIELDS = [
  { id: 'email', value: 'Email' },
  { id: 'firstName', value: 'First Name' },
  { id: 'lastName', value: 'Last Name' }
];

const Index: FC = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [mappings, setMappings] = useState<FieldMapping[]>([]);
  const [hubspotProps, setHubspotProps] = useState<{ id: string; value: string }[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [debugResult, setDebugResult] = useState<string | null>(null);
  const [isLoadingErrors, setIsLoadingErrors] = useState(false);

  const viewDebugLog = async () => {
    setIsLoadingErrors(true);
    setDebugResult(null);
    try {
      const res = await httpClient.fetchWithAuth('/api/debug-log');
      setDebugResult(await res.text());
    } finally {
      setIsLoadingErrors(false);
    }
  };

  useEffect(() => {
    httpClient
      .fetchWithAuth('/api/auth/status')
      .then(res => res.json())
      .then((data: { connected: boolean }) => setIsConnected(data.connected))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (!isConnected) return;
    httpClient.fetchWithAuth('/api/mappings').then(async res => {
      const data = await res.json();
      setMappings(data);
    });

    httpClient.fetchWithAuth('/api/hubspot-properties').then(async res => {
      const data = (await res.json()) as { results: { name: string; label: string }[] };
      setHubspotProps(
        data.results.map(p => ({ id: p.name, value: p.label })).sort((a, b) => a.value.localeCompare(b.value))
      );
    });
  }, [isConnected]);

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      const redirectUri = `${window.location.origin}/oauth-callback.html`;
      const res = await httpClient.fetchWithAuth(`/api/auth/url?redirectUri=${encodeURIComponent(redirectUri)}`);
      const { url } = await res.json();

      const popup = window.open(url, '_blank', 'width=600,height=700');

      const onMessage = async (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        const { code, state } = event.data as { code?: string; state?: string };
        if (!code || !state) return;

        window.removeEventListener('message', onMessage);

        try {
          const cbRes = await httpClient.fetchWithAuth(
            `/api/hubspot-callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}&redirectUri=${encodeURIComponent(redirectUri)}`
          );
          const data = (await cbRes.json()) as { success: boolean };
          setIsConnected(data.success);
        } finally {
          setIsConnecting(false);
          popup?.close();
        }
      };

      window.addEventListener('message', onMessage);
    } catch {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await httpClient.fetchWithAuth('/api/auth/disconnect', { method: 'POST' });
      setIsConnected(false);
    } catch {
      // optionally show an error toast
    }
  };

  const addMapping = () => {
    setMappings(prev => [...prev, { wixField: '', hubspotProperty: '' }]);
  };

  const updateMapping = (index: number, field: keyof FieldMapping, value: string) => {
    setMappings(prev => prev.map((mapping, i) => (i === index ? { ...mapping, [field]: value } : mapping)));
  };

  const removeMapping = (index: number) => {
    setMappings(prev => prev.filter((_, i) => i !== index));
  };

  const saveMapping = async () => {
    const hubspotTargets = mappings.map(m => m.hubspotProperty).filter(Boolean);
    const hasDuplicates = hubspotTargets.length !== new Set(hubspotTargets).size;
    if (hasDuplicates) {
      alert('Each HubSpot property can only be mapped once.');
      return;
    }
    setIsSaving(true);
    try {
      await httpClient.fetchWithAuth('/api/mappings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mappings })
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return null;

  return (
    <WixDesignSystemProvider features={{ newColorsBranding: true }}>
      <Page>
        <Page.Header title='HubSpot Integration' subtitle='Sync your Wix contacts with HubSpot CRM.' />
        <Page.Content>
          {isConnected ? (
            <>
              <Card>
                <Card.Header
                  title='HubSpot'
                  suffix={
                    <Badge skin='success' uppercase={false}>
                      Connected
                    </Badge>
                  }
                />
                <Card.Divider />
                <Card.Content>
                  <Box direction='vertical' gap='SP4'>
                    <Text>Your Wix contacts are syncing with HubSpot.</Text>
                    <Box gap='SP3'>
                      <Button priority='secondary' onClick={handleDisconnect} prefixIcon={<DataDisconnect />}>
                        Disconnect
                      </Button>
                      <Button priority='secondary' onClick={viewDebugLog} disabled={isLoadingErrors}>
                        {isLoadingErrors ? 'Loading…' : 'View Errors'}
                      </Button>
                    </Box>
                    {debugResult && (
                      <Box>
                        <Text size='small'>
                          <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{debugResult}</pre>
                        </Text>
                      </Box>
                    )}
                  </Box>
                </Card.Content>
              </Card>
              <Card>
                <Card.Header title='Field Mapping' />
                <Card.Divider />
                <Card.Content>
                  <Box direction='vertical' gap='SP4'>
                    {mappings.map((mapping, index) => (
                      <Box key={index} gap='SP4' verticalAlign='bottom'>
                        <FormField label='Wix Field'>
                          <Dropdown
                            options={WIX_FIELDS}
                            selectedId={mapping.wixField || undefined}
                            onSelect={opt => updateMapping(index, 'wixField', String(opt.id))}
                            placeholder='Select Wix field'
                          />
                        </FormField>
                        <FormField label='HubSpot Property'>
                          <Dropdown
                            options={hubspotProps}
                            selectedId={mapping.hubspotProperty || undefined}
                            onSelect={opt => updateMapping(index, 'hubspotProperty', String(opt.id))}
                            placeholder='Select HubSpot property'
                          />
                        </FormField>
                        <IconButton onClick={() => removeMapping(index)} priority='secondary'>
                          <Delete />
                        </IconButton>
                      </Box>
                    ))}
                    <Box gap='SP4'>
                      <TextButton onClick={addMapping}>+ Add field</TextButton>
                      <Button onClick={saveMapping} disabled={isSaving}>
                        {isSaving ? 'Saving...' : 'Save mapping'}
                      </Button>
                    </Box>
                  </Box>
                </Card.Content>
              </Card>
            </>
          ) : (
            <EmptyState
              title='Connect to HubSpot'
              subtitle='Sync Wix contacts to HubSpot and capture form submissions as leads.'
              skin='page'>
              <Button onClick={handleConnect} disabled={isConnecting} prefixIcon={<DataConnect />}>
                {isConnecting ? 'Connecting...' : 'Connect HubSpot'}
              </Button>
            </EmptyState>
          )}
        </Page.Content>
      </Page>
    </WixDesignSystemProvider>
  );
};

export default Index;
